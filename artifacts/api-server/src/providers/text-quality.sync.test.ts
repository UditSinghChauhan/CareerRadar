import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The ingest path end to end on real rows (PGlite): an Adzuna posting with a
 * damaged title and a broken employer is stored clean, and a row stored
 * before the cleanup moves off its broken company on the next sync.
 */
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

import { eq } from "drizzle-orm";
import { companiesTable, db, jobsTable } from "@workspace/db";
import { getTestDb, truncateAll, type TestDb } from "../test/pglite";
import { DeduplicationService } from "./deduplication";
import { JobNormalizer } from "./normalizer";
import type { ProviderJob } from "./types";

const URL_1 = "https://www.adzuna.in/details/6002564305";

/** What the Adzuna provider emitted for the live posting. */
function adzunaJob(overrides: Partial<ProviderJob> = {}): ProviderJob {
  return {
    externalId: "6002564305",
    sourceProvider: "adzuna",
    companySlug: "httpswwwicloudemscomvlog",
    companyName: "httpswwwicloudemscomvlog",
    title: "Support Executive (IT) \u00e2\u0080\u0093 Freshers",
    location: "Pune, Maharashtra",
    country: "India",
    description: "Support Executive (IT) \u2013 ERP Support",
    sourceUrl: URL_1,
    applyUrl: URL_1,
    postedDate: new Date("2026-12-13T18:50:50Z"),
    ...overrides,
  };
}

let testDb: TestDb;

beforeAll(async () => {
  testDb = await getTestDb();
});

beforeEach(async () => {
  await truncateAll(testDb);
});

async function companyOf(jobId: string) {
  const [row] = await db
    .select({ name: companiesTable.name, slug: companiesTable.slug })
    .from(jobsTable)
    .innerJoin(companiesTable, eq(companiesTable.id, jobsTable.companyId))
    .where(eq(jobsTable.id, jobId));
  return row;
}

describe("ingest text cleanup", () => {
  it("stores a repaired title and no broken employer", async () => {
    const normalizer = new JobNormalizer();
    const job = await normalizer.normalize(adzunaJob());
    expect(job?.title).toBe("Support Executive (IT) \u2013 Freshers");

    const [result] = await new DeduplicationService().upsertBatch([job!]);
    expect(await companyOf(result!.id)).toEqual({
      name: "Unknown Company",
      slug: "unknown-company",
    });
    const names = (await db.select().from(companiesTable)).map((c) => c.name);
    expect(names).not.toContain("httpswwwicloudemscomvlog");
  });

  it("moves a row stored before the cleanup off its broken company on the next sync", async () => {
    // The row as live CareerRadar holds it today.
    const [broken] = await db
      .insert(companiesTable)
      .values({ name: "WordPress \u203a Error", slug: "wordpress-error" })
      .returning({ id: companiesTable.id });
    const [stored] = await db
      .insert(jobsTable)
      .values({
        companyId: broken!.id,
        title: "Software Tester (Manual & Automation)",
        jobType: "full_time",
        workMode: "onsite",
        status: "active",
        sourcePlatform: "adzuna",
        sourceUrl: URL_1,
        applyUrl: URL_1,
      })
      .returning({ id: jobsTable.id });

    // Same posting, same clean title: only the employer differs.
    const job = await new JobNormalizer().normalize(
      adzunaJob({
        companySlug: "wordpress-error",
        companyName: "WordPress \u203a Error",
        title: "Software Tester (Manual & Automation)",
      }),
    );
    const [result] = await new DeduplicationService().upsertBatch([job!]);

    expect(result).toEqual({ action: "update", id: stored!.id });
    expect((await companyOf(stored!.id))?.slug).toBe("unknown-company");
  });

  it("leaves a clean posting from a known employer unchanged", async () => {
    const job = await new JobNormalizer().normalize(
      adzunaJob({
        companySlug: "fiserv",
        companyName: "Fiserv",
        title: "Technology Analyst Trainee (Apprentice)",
      }),
    );
    const dedupe = new DeduplicationService();
    const [first] = await dedupe.upsertBatch([job!]);
    const [second] = await dedupe.upsertBatch([job!]);
    expect(first?.action).toBe("insert");
    expect(second).toEqual({ action: "skip", id: first!.id });
    expect(await companyOf(first!.id)).toEqual({
      name: "Fiserv",
      slug: "fiserv",
    });
  });
});

describe("ingest of postings that are not real or misstate pay", () => {
  it("skips a placeholder employer and creates no company for it", async () => {
    const job = await new JobNormalizer().normalize(
      adzunaJob({
        companySlug: "test",
        companyName: "Test",
        title: "Java Fresher Mail",
      }),
    );
    expect(job).toBeNull();
    expect(await db.select().from(companiesTable)).toEqual([]);
  });

  it("stores no salary when Adzuna's figure cannot be a year's pay", async () => {
    const job = await new JobNormalizer().normalize(
      adzunaJob({
        companySlug: "site4placements",
        companyName: "Site4Placements",
        salaryMin: 6_000,
        salaryMax: 840_000,
      }),
    );
    expect(job).toMatchObject({ companyId: expect.any(String) });
    expect(job?.salaryMin).toBeUndefined();
    expect(job?.salaryMax).toBeUndefined();
  });

  it("keeps an annual salary as the advert gave it", async () => {
    const job = await new JobNormalizer().normalize(
      adzunaJob({ salaryMin: 360_000, salaryMax: 450_000 }),
    );
    expect(job).toMatchObject({ salaryMin: 360_000, salaryMax: 450_000 });
  });
});
