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

import { db, profilesTable, settingsTable } from "@workspace/db";
import { getTestDb, truncateAll } from "../test/pglite";
import dashboardRouter from "./dashboard";
import profileRouter from "./profile";
import settingsRouter from "./settings";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: () => {} } });
    next();
  });
  app.use("/api", settingsRouter, profileRouter, dashboardRouter);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(() => server.close());
beforeEach(async () => truncateAll(await getTestDb()));

const put = (path: string, body: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

it.each(["India", "+05:30", ""])(
  "refuses %j as a time zone and keeps the old one",
  async (timezone) => {
    expect((await put("/settings", { timezone })).status).toBe(400);
    expect((await put("/settings", { timezone: "Asia/Dubai" })).status).toBe(
      200,
    );
    expect((await put("/settings", { timezone })).status).toBe(400);
    const [row] = await db.select().from(settingsTable);
    expect(row?.timezone).toBe("Asia/Dubai");
  },
);

it("still builds Today's ten for an account that saved a bad zone earlier", async () => {
  await db
    .insert(settingsTable)
    .values({ clerkId: "user_student", timezone: "India" });
  const res = await fetch(`${baseUrl}/dashboard/today`);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    progress: { timezone: "Asia/Kolkata" },
  });
});

it("clears a graduation year and a CGPA sent as null", async () => {
  await db.insert(profilesTable).values({
    clerkId: "user_student",
    name: "Student",
    email: "student@example.test",
    graduationYear: 2027,
    cgpa: 7.5,
  });
  const res = await put("/profile", { graduationYear: null, cgpa: null });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ graduationYear: null, cgpa: null });
});
