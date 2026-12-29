import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  vi,
} from "vitest";

/**
 * The daily gate across CONSECUTIVE syncs, end to end.
 *
 * metered-interval.test.ts proves the gate's arithmetic against rows the test
 * wrote itself. That is exactly how a skipped run being logged as a success
 * went unnoticed: every sync restarted the 24-hour wait, so Google Jobs never
 * ran. Here the scheduler writes the rows and the gate reads them back, with
 * only the clock and the network replaced.
 */
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

vi.mock("./config", () => ({
  getEnabledConfigs: () => [
    {
      companySlug: "__jsearch__",
      providerName: "jsearch",
      providerId: "google-jobs-india",
    },
  ],
  RETIRED_BOARDS: [],
}));

import { db, jobsTable, providerSyncLogsTable } from "@workspace/db";
import { getTestDb, truncateAll, type TestDb } from "../test/pglite";
import { SchedulerService } from "./scheduler";

const START = new Date("2026-12-26T00:00:00.000Z");

/** Requests one full run spends: 3 queries x 2 pages. */
const REQUESTS_PER_RUN = 6;

const fetchMock = vi.fn();

function answerWithJobs() {
  let n = 0;
  fetchMock.mockImplementation(async () => {
    n++;
    return new Response(
      JSON.stringify({
        data: {
          jobs: [
            {
              job_id: `google-${n}`,
              job_title: "Software Engineer Intern",
              employer_name: "Acme",
              job_country: "IN",
              job_city: "Pune",
              job_apply_link: `https://example.com/jobs/${n}`,
            },
          ],
        },
      }),
    );
  });
}

function answerWithStatus(status: number) {
  fetchMock.mockImplementation(async () => new Response("", { status }));
}

/** Run one sync `hours` after START, on a fresh instance as after a restart. */
async function syncAt(hours: number) {
  vi.setSystemTime(new Date(START.getTime() + hours * 3_600_000));
  const before = fetchMock.mock.calls.length;
  const run = await new SchedulerService().runAll();
  return { run, requests: fetchMock.mock.calls.length - before };
}

async function loggedStatuses() {
  const rows = await db
    .select({ status: providerSyncLogsTable.status })
    .from(providerSyncLogsTable)
    .orderBy(providerSyncLogsTable.startedAt);
  return rows.map((r) => r.status);
}

describe("JSearch across consecutive syncs", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await getTestDb();
  });

  beforeAll(async () => {
    await truncateAll(testDb);
  });

  // Jobs and log rows only. The normalizer is a singleton that caches company
  // ids, so emptying `companies` between tests would leave it holding ids that
  // no longer exist.
  beforeEach(async () => {
    await db.delete(jobsTable);
    await db.delete(providerSyncLogsTable);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("JSEARCH_API_KEY", "test-key");
    vi.stubEnv("JSEARCH_MIN_INTERVAL_HOURS", "24");
    vi.stubEnv("JSEARCH_MAX_REQUESTS", String(REQUESTS_PER_RUN));
    // Only the clock: the polite pauses between requests stay real.
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("runs again a day later, however many syncs were skipped in between", async () => {
    answerWithJobs();

    const requests = [];
    for (const hour of [0, 6, 12, 18, 24, 30]) {
      requests.push((await syncAt(hour)).requests);
    }

    expect(requests).toEqual([REQUESTS_PER_RUN, 0, 0, 0, REQUESTS_PER_RUN, 0]);
    expect(await loggedStatuses()).toEqual([
      "success",
      "skipped",
      "skipped",
      "skipped",
      "success",
      "skipped",
    ]);
    expect(await db.select().from(jobsTable)).toHaveLength(
      2 * REQUESTS_PER_RUN,
    );
  }, 30_000);

  it("a skipped run is neither an error nor a completed run in the summary", async () => {
    answerWithJobs();
    await syncAt(0);

    const { run } = await syncAt(6);

    expect(run.errors).toBe(0);
    expect(run.results[0]).toMatchObject({ skipped: "too-soon", rawCount: 0 });
    expect(run.results[0]?.error).toBeUndefined();
  }, 30_000);

  it("records a failure when every query failed, and still waits a day before spending more", async () => {
    // 403 is not retried, so this is one request per query.
    answerWithStatus(403);

    const first = await syncAt(0);
    expect(first.run.errors).toBe(1);
    expect(first.run.results[0]?.error).toContain("HTTP 403");

    expect((await syncAt(6)).requests).toBe(0);
    expect((await syncAt(24)).requests).toBeGreaterThan(0);
    expect(await loggedStatuses()).toEqual(["failure", "skipped", "failure"]);
  }, 30_000);

  it("a missing key is a skip, so adding the key takes effect on the next sync", async () => {
    vi.stubEnv("JSEARCH_API_KEY", "");
    expect((await syncAt(0)).run.results[0]?.skipped).toBe("not-configured");

    vi.stubEnv("JSEARCH_API_KEY", "test-key");
    answerWithJobs();
    expect((await syncAt(1)).requests).toBe(REQUESTS_PER_RUN);
  }, 30_000);
});
