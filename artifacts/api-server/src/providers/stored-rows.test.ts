import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Rows stored before the ingest rules existed, corrected by an ordinary sync
 * (PGlite). Dedupe never rewrites a salary, and an aggregator posting that
 * drops out of the search results is not touched again until it ages out, so
 * fixing ingest alone would leave these on the board for weeks.
 */
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});
// No provider runs: only what the sync does to rows already stored.
vi.mock("./config", () => ({ getEnabledConfigs: () => [] }));

import { companiesTable, db, jobsTable, type InsertJob } from "@workspace/db";
import { getTestDb, truncateAll, type TestDb } from "../test/pglite";
import { SchedulerService } from "./scheduler";

let testDb: TestDb;

beforeAll(async () => {
  testDb = await getTestDb();
});

beforeEach(async () => {
  await truncateAll(testDb);
});

async function store(
  companyName: string,
  job: Partial<InsertJob> = {},
): Promise<string> {
  const [company] = await db
    .insert(companiesTable)
    .values({ name: companyName, slug: companyName.toLowerCase() })
    .returning({ id: companiesTable.id });
  const [row] = await db
    .insert(jobsTable)
    .values({
      companyId: company!.id,
      title: "Java Developer Fresher",
      jobType: "full_time",
      workMode: "onsite",
      status: "active",
      sourcePlatform: "adzuna",
      sourceUrl: `https://example.test/${companyName}`,
      postedDate: new Date(),
      ...job,
    })
    .returning({ id: jobsTable.id });
  return row!.id;
}

async function stored(id: string) {
  const rows = await db.select().from(jobsTable);
  const { status, salaryMin, salaryMax, currency } = rows.find(
    (r) => r.id === id,
  )!;
  return { status, salaryMin, salaryMax, currency };
}

describe("rows stored before the ingest rules", () => {
  it("closes the postings of placeholder employers, and only those", async () => {
    const test = await store("Test");
    const xyz = await store("XYZ");
    const real = await store("TestGorilla");

    const result = await new SchedulerService().runAll();

    expect(result.totalClosed).toBe(2);
    expect((await stored(test)).status).toBe("closed");
    expect((await stored(xyz)).status).toBe("closed");
    expect((await stored(real)).status).toBe("active");
  });

  it("blanks pay that cannot be a year's, and keeps pay that can", async () => {
    // Site4Placements and an advert reading "₹10,000–₹15,000 per month", as
    // the live table held them.
    const mixed = await store("Site4Placements", {
      salaryMin: 6_000,
      salaryMax: 840_000,
    });
    const monthly = await store("Monthly Co", {
      salaryMin: 10_000,
      salaryMax: 15_000,
    });
    const annual = await store("Annual Co", {
      salaryMin: 360_000,
      salaryMax: 450_000,
    });
    const openEnded = await store("Open Ended Co", { salaryMin: 100_000 });

    await new SchedulerService().runAll();

    const blank = { salaryMin: null, salaryMax: null };
    expect(await stored(mixed)).toMatchObject(blank);
    expect(await stored(monthly)).toMatchObject(blank);
    expect(await stored(annual)).toMatchObject({
      salaryMin: 360_000,
      salaryMax: 450_000,
    });
    expect(await stored(openEnded)).toMatchObject({
      salaryMin: 100_000,
      salaryMax: null,
    });
  });

  it("labels RemoteOK's pay as the US dollars it is", async () => {
    const small = await store("Small Remote Co", {
      sourcePlatform: "remoteok",
      salaryMin: 60_000,
      salaryMax: 90_000,
    });

    await new SchedulerService().runAll();

    // Relabelled before the rupee floor is applied, so it is not blanked.
    expect(await stored(small)).toMatchObject({
      salaryMin: 60_000,
      salaryMax: 90_000,
      currency: "USD",
    });
  });

  it("never touches a posting someone captured themselves", async () => {
    const mine = await store("Test", {
      capturedBy: "user_real_student",
      sourcePlatform: "manual",
      salaryMin: 50_000,
    });

    await new SchedulerService().runAll();

    expect(await stored(mine)).toMatchObject({
      status: "active",
      salaryMin: 50_000,
    });
  });

  it("changes nothing on a second run", async () => {
    await store("Test");
    await store("Monthly Co", { salaryMin: 10_000, salaryMax: 15_000 });
    await store("Remote Co", { sourcePlatform: "remoteok", salaryMin: 60_000 });
    await new SchedulerService().runAll();
    const before = await db.select().from(jobsTable).orderBy(jobsTable.id);

    const second = await new SchedulerService().runAll();

    expect(second.totalClosed).toBe(0);
    expect(await db.select().from(jobsTable).orderBy(jobsTable.id)).toEqual(
      before,
    );
  });
});
