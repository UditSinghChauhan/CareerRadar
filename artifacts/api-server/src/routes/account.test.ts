import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";

const clerk = vi.hoisted(() => ({
  userId: "user_leaving" as string | null,
  deleteUser: vi.fn(),
}));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: clerk.userId }),
  createClerkClient: () => ({ users: { deleteUser: clerk.deleteUser } }),
}));

import { eq, getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as schema from "@workspace/db/schema";
import { getTestDb, truncateAll } from "../test/pglite";
import accountRouter from "./account";

const {
  applicationsTable,
  bookmarksTable,
  companiesTable,
  jobDismissalsTable,
  jobMatchScoresTable,
  jobsTable,
  notificationsTable,
  profilesTable,
  savedSearchesTable,
  settingsTable,
} = schema;

let server: Server;
let url: string;
let db: Awaited<ReturnType<typeof getTestDb>>;
const profileIds: Record<string, string> = {};

async function addStudent(clerkId: string, jobId: string, companyId: string) {
  const [profile] = await db
    .insert(profilesTable)
    .values({ clerkId, name: clerkId, email: `${clerkId}@example.test` })
    .returning({ id: profilesTable.id });
  const profileId = (profileIds[clerkId] = profile!.id);
  await db.insert(settingsTable).values({ clerkId });
  await db.insert(jobsTable).values({
    companyId,
    title: `captured by ${clerkId}`,
    jobType: "internship",
    capturedBy: clerkId,
  });
  await db
    .insert(applicationsTable)
    .values({ clerkId, jobId, notes: `note by ${clerkId}` });
  await db.insert(bookmarksTable).values({ clerkId, jobId });
  await db.insert(savedSearchesTable).values({ clerkId, name: "Remote" });
  await db.insert(notificationsTable).values({
    clerkId,
    type: "deadline_reminder",
    title: "Closes tomorrow",
    message: "SDE Intern",
    dedupeKey: `deadline:${jobId}`,
  });
  await db.insert(jobDismissalsTable).values({ profileId, jobId });
  await db.insert(jobMatchScoresTable).values({
    profileId,
    jobId,
    score: 70,
    summary: "Fits",
    matchingSkills: [],
    missingSkills: [],
    recommendations: [],
    profileFingerprint: "f",
    model: "m",
  });
}

/** Rows per student in every table of the schema that points at a student. */
async function rowsOf(clerkId: string) {
  const counts: Record<string, number> = {};
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    const columns = getTableColumns(table) as Record<string, PgColumn>;
    const byClerkId = columns["clerkId"] ?? columns["capturedBy"];
    const [column, value] = byClerkId
      ? [byClerkId, clerkId]
      : [columns["profileId"], profileIds[clerkId]!];
    if (!column) continue;
    counts[getTableName(table)] = await db.$count(table, eq(column, value));
  }
  return counts;
}

beforeAll(async () => {
  db = await getTestDb();
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { log: { error: () => {} } });
    next();
  });
  app.use("/api", accountRouter);
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/account`;
});
afterAll(() => server.close());

beforeEach(async () => {
  clerk.userId = "user_leaving";
  clerk.deleteUser.mockReset().mockResolvedValue({});
  await truncateAll(db);
  const [company] = await db
    .insert(companiesTable)
    .values({ name: "Acme", slug: "acme" })
    .returning({ id: companiesTable.id });
  const [job] = await db
    .insert(jobsTable)
    .values({
      title: "SDE Intern",
      companyId: company!.id,
      jobType: "internship",
      applyUrl: "https://example.test/job",
      sourcePlatform: "greenhouse",
      sourceUrl: "https://example.test/job",
    } as typeof jobsTable.$inferInsert)
    .returning({ id: jobsTable.id });
  await addStudent("user_leaving", job!.id, company!.id);
  await addStudent("user_staying", job!.id, company!.id);
});

// If this fails on a table you just added, a student's rows in it are neither
// exported nor deleted. Cover it in account.repository.ts, then seed it above.
it("knows every table that points at a student", async () => {
  for (const [table, count] of Object.entries(await rowsOf("user_leaving"))) {
    expect(count, table).toBe(1);
  }
});

it("exports the student's own records and nobody else's", async () => {
  const res = await fetch(`${url}/export`);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const text = await res.text();
  expect(text).not.toContain("user_staying");

  const data = JSON.parse(text) as Record<string, unknown>;
  expect(data["profile"]).toMatchObject({ clerkId: "user_leaving" });
  expect(data["settings"]).toMatchObject({ clerkId: "user_leaving" });
  const job = { title: "SDE Intern", company: "Acme" };
  expect(data["applications"]).toMatchObject([
    { notes: "note by user_leaving", job },
  ]);
  for (const key of ["bookmarks", "dismissedJobs", "aiMatches"]) {
    expect(data[key], key).toMatchObject([{ job }]);
  }
  expect(data["capturedJobs"]).toMatchObject([
    { title: "captured by user_leaving", company: "Acme" },
  ]);
  expect(data["savedSearches"]).toMatchObject([{ name: "Remote" }]);
  expect(data["notifications"]).toMatchObject([{ title: "Closes tomorrow" }]);
});

it("deletes every row and the sign-in, and leaves other students alone", async () => {
  const others = await rowsOf("user_staying");
  expect((await fetch(url, { method: "DELETE" })).status).toBe(204);

  for (const [table, count] of Object.entries(await rowsOf("user_leaving"))) {
    expect(count, table).toBe(0);
  }
  expect(await rowsOf("user_staying")).toEqual(others);
  // The shared job and the other student's capture.
  expect(await db.$count(jobsTable)).toBe(2);
  expect(clerk.deleteUser).toHaveBeenCalledExactlyOnceWith("user_leaving");
});

it("reports a sign-in it could not delete, and finishes on a second try", async () => {
  clerk.deleteUser.mockRejectedValueOnce(new Error("Clerk is down"));
  expect((await fetch(url, { method: "DELETE" })).status).toBe(500);

  clerk.deleteUser.mockRejectedValueOnce(
    Object.assign(new Error("Not found"), { status: 404 }),
  );
  expect((await fetch(url, { method: "DELETE" })).status).toBe(204);
});

it("needs a session", async () => {
  clerk.userId = null;
  expect((await fetch(`${url}/export`)).status).toBe(401);
  expect((await fetch(url, { method: "DELETE" })).status).toBe(401);
  expect(clerk.deleteUser).not.toHaveBeenCalled();
});
