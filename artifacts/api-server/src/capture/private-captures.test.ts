import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

import {
  companiesTable,
  db,
  jobsTable,
  profilesTable,
  savedSearchesTable,
} from "@workspace/db";
import { getTestDb, truncateAll } from "../test/pglite";
import { generateNotifications } from "../notifications/generator";
import { dailyQueue } from "../queue/daily-queue.repository";
import { companiesRepository } from "../repositories/companies.repository";
import { jobMatchScoresRepository } from "../repositories/jobMatchScores.repository";
import { jobsRepository } from "../repositories/jobs.repository";
import { readPublicStats } from "../routes/public-stats";
import { applicationsService } from "../services/applications.service";
import { bookmarksService } from "../services/bookmarks.service";
import { jobsService } from "../services/jobs.service";
import { captureService } from "./capture.service";

const MINE = "user_mine";
const OTHER = "user_other";
const LINK = "https://board.example.test/jobs/1";
let testDb: Awaited<ReturnType<typeof getTestDb>>;
let jobId: string;
let profiles: Record<string, string>;

const capture = (clerkId: string, description = "call Priya on 98…") =>
  captureService.confirm(clerkId, {
    title: "Software Engineer Intern",
    companyName: "Acme",
    location: "Bengaluru, India",
    deadline: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    description,
    sourceUrl: LINK,
  });

beforeAll(async () => {
  testDb = await getTestDb();
});
beforeEach(async () => {
  await truncateAll(testDb);
  const rows = await db
    .insert(profilesTable)
    .values(
      [MINE, OTHER].map((clerkId) => ({ clerkId, name: "S", email: "s@x.t" })),
    )
    .returning({ id: profilesTable.id, clerkId: profilesTable.clerkId });
  profiles = Object.fromEntries(rows.map((r) => [r.clerkId, r.id]));
  jobId = (await capture(MINE)).job.id;
});

/** Every read that lists, finds or counts jobs, as one viewer. */
const readsFor = (clerkId: string | null) => {
  const queue = (id: string) =>
    dailyQueue({
      clerkId: id,
      profileId: profiles[id]!,
      graduationYear: null,
      limit: 10,
      now: new Date(),
      queueDay: "2026-12-26",
    } as Parameters<typeof dailyQueue>[0]);
  return {
    list: async () => (await jobsService.list({}, { clerkId })).data.length,
    search: async () =>
      (await jobsService.list({ search: "engineer" }, { clerkId })).data.length,
    byId: async () => Number(!!(await jobsService.get(jobId, { clerkId }))),
    closing: async () => (await jobsService.getClosingSoon(7, clerkId)).length,
    active: () => jobsRepository.countActive(clerkId),
    closingCount: () => jobsRepository.countClosingSoon(7, clerkId),
    ...(clerkId && {
      queue: async () => (await queue(clerkId)).items.length,
      openRoles: async () =>
        (await companiesRepository.withOpenRoles(clerkId, 5)).length,
      aiBatch: async () =>
        (
          await jobMatchScoresRepository.selectUnscoredTopByRelevance(
            profiles[clerkId]!,
            "f",
            null,
            10,
          )
        ).length,
    }),
  };
};

it("shows a captured job everywhere to the student who added it", async () => {
  for (const [name, read] of Object.entries(readsFor(MINE))) {
    expect(await read(), name).toBe(1);
  }
});

it.each([OTHER, null])("shows it nowhere to %s", async (viewer) => {
  for (const [name, read] of Object.entries(readsFor(viewer))) {
    expect(await read(), name).toBe(0);
  }
  expect((await readPublicStats()).activePostings).toBe(0);
});

it("does not let another student reach it by its id", async () => {
  await expect(applicationsService.create(OTHER, { jobId })).rejects.toThrow(
    /not found/,
  );
  await expect(bookmarksService.add(OTHER, jobId)).rejects.toThrow(/not found/);
  expect((await applicationsService.create(MINE, { jobId })).jobId).toBe(jobId);
});

it("gives each student their own copy of the same posting", async () => {
  const again = await capture(MINE);
  expect(again).toMatchObject({ duplicate: true, job: { id: jobId } });

  const theirs = await capture(OTHER, "their own paste");
  expect(theirs.duplicate).toBe(false);
  expect(theirs.job.description).toBe("their own paste");
});

it("still recognises a posting that a source already brought in", async () => {
  const [company] = await db.select().from(companiesTable);
  const [shared] = await db
    .insert(jobsTable)
    .values({
      companyId: company!.id,
      title: "SDE 1",
      jobType: "full_time",
      sourceUrl: "https://jobs.lever.co/acme/1",
      sourcePlatform: "lever",
    })
    .returning();
  const found = await captureService.confirm(OTHER, {
    title: "SDE 1",
    companyName: "Acme",
    sourceUrl: "https://jobs.lever.co/acme/1",
  });
  expect(found).toMatchObject({ duplicate: true, job: { id: shared!.id } });
});

it("alerts nobody about it, its owner included", async () => {
  await db.insert(savedSearchesTable).values(
    [MINE, OTHER].map((clerkId) => ({
      clerkId,
      name: "All",
      filters: {},
      createdAt: new Date(0),
    })),
  );
  const [captured] = await db
    .select()
    .from(jobsTable)
    .where(eq(jobsTable.id, jobId));
  const { id: _, capturedBy: __, ...posting } = captured!;
  const [shared] = await db
    .insert(jobsTable)
    .values({ ...posting, sourceUrl: "https://example.test/shared" })
    .returning();

  await generateNotifications();
  const rows = await testDb.query.notificationsTable.findMany();
  expect(rows.map((r) => [r.clerkId, r.relatedJobId]).sort()).toEqual([
    [MINE, shared!.id],
    [OTHER, shared!.id],
  ]);
});
