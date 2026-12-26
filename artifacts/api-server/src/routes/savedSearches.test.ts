import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";

const caller = vi.hoisted(() => ({ userId: "user_a" as string | null }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: caller.userId }),
}));

import { getTestDb, truncateAll } from "../test/pglite";
import savedSearchesRouter from "./savedSearches";

let server: Server;
let url: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = { error: vi.fn(), warn: vi.fn() } as never;
    next();
  });
  app.use("/api", savedSearchesRouter);
  server = app.listen(0);
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/saved-searches`;
});
afterAll(() => server.close());

beforeEach(async () => {
  await truncateAll(await getTestDb());
  caller.userId = "user_a";
});

const create = (filters: unknown, name = "Internships") =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, filters }),
  });
const list = async () =>
  (await (await fetch(url)).json()) as Array<{ id: string; filters: unknown }>;

it("keeps the filters that decide which jobs match, and nothing else", async () => {
  const res = await create({
    jobType: "internship",
    locations: ["Pune", "NCR"],
    skills: [],
    status: "closed",
    clerkId: "user_b",
  });
  expect(res.status).toBe(201);
  expect((await list()).map((a) => a.filters)).toEqual([
    { jobType: "internship", locations: ["NCR", "Pune"] },
  ]);
});

it("returns the alert a student already has instead of a second one", async () => {
  const first = await create({ locations: ["Pune", "NCR"] });
  const again = await create({ locations: ["NCR", "Pune"], search: " " });
  expect(again.status).toBe(200);
  expect(await again.json()).toEqual(await first.json());
  expect(await list()).toHaveLength(1);
});

it("makes one alert out of a double click", async () => {
  await Promise.all([create({}), create({})]);
  expect(await list()).toHaveLength(1);
});

it("stops at ten alerts, for that student alone", async () => {
  for (let i = 0; i < 10; i++) {
    expect((await create({ search: `role ${i}` })).status).toBe(201);
  }
  const refused = await create({ search: "one more" });
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ error: "alert_limit" });
  expect((await create({ search: "role 3" })).status).toBe(200);

  caller.userId = "user_b";
  expect((await create({ search: "one more" })).status).toBe(201);
});

it.each([
  ["a company that is not an id", { companyId: "acme" }],
  ["an unknown job type", { jobType: "gig" }],
  ["a search that goes on forever", { search: "x".repeat(201) }],
])("refuses %s", async (_, filters) => {
  expect((await create(filters)).status).toBe(400);
  expect(await list()).toEqual([]);
});

it("removes only the caller's own alert", async () => {
  await create({});
  const [alert] = await list();
  const remove = (id: string) => fetch(`${url}/${id}`, { method: "DELETE" });

  caller.userId = "user_b";
  expect((await remove(alert!.id)).status).toBe(404);
  caller.userId = "user_a";
  expect((await remove("nonsense")).status).toBe(404);
  expect((await remove(alert!.id)).status).toBe(204);
  expect(await list()).toEqual([]);
});
