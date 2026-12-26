import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: "user_student" }),
  createClerkClient: () => ({}),
}));

import {
  bookmarksTable,
  companiesTable,
  db,
  jobsTable,
  type InsertJob,
} from "@workspace/db";
import { getTestDb, truncateAll } from "../test/pglite";
import dashboardRouter from "./dashboard";

let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: () => {} } });
    next();
  });
  app.use("/api", dashboardRouter);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/dashboard/companies`;
});
afterAll(() => server.close());
beforeEach(async () => truncateAll(await getTestDb()));

let n = 0;
async function company(name: string, open: number, closedOrSenior = 0) {
  const [row] = await db
    .insert(companiesTable)
    .values({ name, slug: name.toLowerCase() })
    .returning({ id: companiesTable.id });
  const job = (over: Partial<InsertJob>): InsertJob => ({
    companyId: row!.id,
    title: `Role ${++n}`,
    jobType: "internship",
    workMode: "onsite",
    status: "active",
    isFresherEligible: true,
    ...over,
  });
  const jobs = await db
    .insert(jobsTable)
    .values([
      ...Array.from({ length: open }, () => job({})),
      ...Array.from({ length: closedOrSenior }, (_, i) =>
        job(i % 2 ? { status: "closed" } : { isFresherEligible: false }),
      ),
    ])
    .returning({ id: jobsTable.id });
  return jobs.map((j) => j.id);
}
const read = async () =>
  (await fetch(url)).json() as Promise<{
    bookmarked: boolean;
    companies: { name: string; openRoles: number }[];
  }>;
const shape = (body: Awaited<ReturnType<typeof read>>) =>
  body.companies.map((c) => [c.name, c.openRoles]);

it("counts every open fresher role, not the first page of jobs", async () => {
  // Older than the 100 newest jobs, which is where the count used to stop.
  const [old] = await company("United", 3, 4);
  await company("Flood", 120);
  await db
    .insert(bookmarksTable)
    .values({ clerkId: "user_student", jobId: old! });

  const body = await read();
  expect(body.bookmarked).toBe(true);
  expect(shape(body)).toEqual([["United", 3]]);
});

it("counts roles, not bookmarks, and keeps a company with none open", async () => {
  const two = await company("Two", 2);
  const [gone] = await company("Gone", 0, 1);
  await db
    .insert(bookmarksTable)
    .values(
      [...two, gone!].map((jobId) => ({ clerkId: "user_student", jobId })),
    );
  expect(shape(await read())).toEqual([
    ["Two", 2],
    ["Gone", 0],
  ]);
});

it("shows the top hirers until something is bookmarked", async () => {
  await company("Small", 1);
  await company("Big", 5);
  await company("SeniorOnly", 0, 3);
  const [theirs] = await company("Other", 2);
  await db
    .insert(bookmarksTable)
    .values({ clerkId: "someone_else", jobId: theirs! });

  const body = await read();
  expect(body.bookmarked).toBe(false);
  expect(shape(body)).toEqual([
    ["Big", 5],
    ["Other", 2],
    ["Small", 1],
  ]);
});
