import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from "vitest";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";

/**
 * Two students from different batches, one deployment. Real routes and real
 * SQL (PGlite): the same three postings are ranked for whoever is signed in,
 * and nobody's profile changes what anybody else sees.
 */
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

vi.mock("@clerk/express", () => ({
  getAuth: vi.fn(),
  createClerkClient: () => ({ users: { getUser: vi.fn() } }),
}));

import { getAuth } from "@clerk/express";
import {
  companiesTable,
  db,
  jobsTable,
  profilesTable,
  notificationsTable,
  savedSearchesTable,
} from "@workspace/db";
import { getTestDb, truncateAll, type TestDb } from "../test/pglite";
import { generateNotifications } from "../notifications/generator";
import dashboardRouter from "../routes/dashboard";
import jobsRouter from "../routes/jobs";
import profileRouter from "../routes/profile";
import { jobMatchScoresRepository } from "../repositories/jobMatchScores.repository";
import { jobsService } from "../services/jobs.service";
import { backfillRelevance } from "./backfill-relevance";

/** Relative to today, because the classifier only trusts years near it. */
const FINAL_YEAR = new Date().getFullYear() + 1;
const PRE_FINAL = FINAL_YEAR + 1;

const ASHA = "user_final_year";
const RAVI = "user_pre_final";
const NO_YEAR = "user_without_year";

const FOR_FINAL_YEAR = "SDE Intern, final-year batch";
const FOR_PRE_FINAL = "SDE Intern, pre-final batch";
const FOR_ANYONE = "SDE Intern, any batch";

interface JobBody {
  id: string;
  title: string;
  relevanceScore: number;
  relevanceSignals: string[];
}

let testDb: TestDb;
let server: Server;
let baseUrl: string;

async function getJson<T>(as: string | null, path: string): Promise<T> {
  vi.mocked(getAuth).mockReturnValue({
    userId: as,
  } as unknown as ReturnType<typeof getAuth>);
  const res = await fetch(`${baseUrl}/api${path}`);
  expect(res.status, path).toBe(200);
  return (await res.json()) as T;
}

async function jobs(as: string | null, query = ""): Promise<JobBody[]> {
  const body = await getJson<{ data: JobBody[] }>(
    as,
    `/jobs?sort=relevance${query}`,
  );
  return body.data;
}

async function scores(as: string | null): Promise<Record<string, number>> {
  return Object.fromEntries(
    (await jobs(as)).map((j) => [j.title, j.relevanceScore]),
  );
}

beforeAll(async () => {
  testDb = await getTestDb();
  const app: Express = express();
  app.use(express.json());
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as unknown as { log: { error: () => void } }).log = {
      error: () => {},
    };
    next();
  });
  app.use("/api", profileRouter, dashboardRouter, jobsRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  await truncateAll(testDb);
  await db.insert(profilesTable).values(
    [
      { clerkId: ASHA, graduationYear: FINAL_YEAR },
      { clerkId: RAVI, graduationYear: PRE_FINAL },
      { clerkId: NO_YEAR, graduationYear: null },
    ].map((p) => ({ ...p, name: p.clerkId, email: `${p.clerkId}@test.dev` })),
  );
  const [company] = await db
    .insert(companiesTable)
    .values({ name: "Acme", slug: "acme" })
    .returning({ id: companiesTable.id });

  // Through the service, so the write path classifies them. Each is an India
  // internship posted today: 90 + 10 + 10 = 110 before the batch and the cap.
  for (const [title, eligibleBatch] of [
    [FOR_FINAL_YEAR, [FINAL_YEAR]],
    [FOR_PRE_FINAL, [PRE_FINAL]],
    [FOR_ANYONE, []],
  ] as const) {
    await jobsService.create({
      companyId: company!.id,
      title,
      location: "Pune",
      workMode: "onsite",
      jobType: "internship",
      eligibleBatch: [...eligibleBatch],
    });
  }
});

describe("each student's jobs are ranked for their own batch", () => {
  it("demotes the other batch's posting, not their own", async () => {
    expect(await scores(ASHA)).toEqual({
      [FOR_FINAL_YEAR]: 100,
      [FOR_ANYONE]: 100,
      [FOR_PRE_FINAL]: 70, // 110 − 40: applied before the cap, not to 100
    });
    expect(await scores(RAVI)).toEqual({
      [FOR_FINAL_YEAR]: 70,
      [FOR_ANYONE]: 100,
      [FOR_PRE_FINAL]: 100,
    });
    expect((await jobs(ASHA)).at(-1)?.title).toBe(FOR_PRE_FINAL);
    expect((await jobs(RAVI)).at(-1)?.title).toBe(FOR_FINAL_YEAR);
  });

  it("the minimum-score filter reads the same personal score", async () => {
    const titles = async (as: string) =>
      (await jobs(as, "&minRelevanceScore=80")).map((j) => j.title).sort();
    expect(await titles(ASHA)).toEqual([FOR_ANYONE, FOR_FINAL_YEAR].sort());
    expect(await titles(RAVI)).toEqual([FOR_ANYONE, FOR_PRE_FINAL].sort());
  });

  it("Today's ten puts the other batch's posting last", async () => {
    const queue = async (as: string) =>
      (
        await getJson<{
          items: Array<{
            job: JobBody;
            components: { relevanceScore: number };
          }>;
        }>(as, "/dashboard/today")
      ).items;

    for (const [student, notTheirs] of [
      [ASHA, FOR_PRE_FINAL],
      [RAVI, FOR_FINAL_YEAR],
    ] as const) {
      const items = await queue(student);
      expect(items).toHaveLength(3);
      expect(items.at(-1)!.job.title).toBe(notTheirs);
      expect(items.at(-1)!.components.relevanceScore).toBe(70);
      // The row and its breakdown never disagree about the score.
      for (const item of items) {
        expect(item.job.relevanceScore).toBe(item.components.relevanceScore);
      }
    }
  });

  it("a job's own page and its reasons agree with the list", async () => {
    for (const [student, year] of [
      [ASHA, FINAL_YEAR],
      [RAVI, PRE_FINAL],
    ] as const) {
      for (const job of await jobs(student)) {
        const single = await getJson<JobBody>(student, `/jobs/${job.id}`);
        expect(single.relevanceScore).toBe(job.relevanceScore);
        expect(single.relevanceSignals).toEqual(job.relevanceSignals);
        // The batch reason names the reader's year, and only the reader's.
        const reasons = job.relevanceSignals.filter((s) =>
          /^batch (matches|excludes)/.test(s),
        );
        expect(reasons).toEqual(
          job.title === FOR_ANYONE
            ? []
            : [
                job.relevanceScore === 70
                  ? `batch excludes ${year} −40`
                  : `batch matches ${year} +10`,
              ],
        );
      }
    }
  });

  it("the nightly AI batch spends its budget on that student's top jobs", async () => {
    const top = await jobMatchScoresRepository.selectUnscoredTopByRelevance(
      "00000000-0000-4000-8000-000000000000",
      "fingerprint",
      PRE_FINAL,
      2,
    );
    expect(top.map((j) => j.title).sort()).toEqual(
      [FOR_ANYONE, FOR_PRE_FINAL].sort(),
    );
  });

  it("new-job alerts apply the threshold to the searcher's own score", async () => {
    vi.stubEnv("NOTIFY_NEW_JOB_MIN_SCORE", "80");
    await db.insert(savedSearchesTable).values(
      [ASHA, RAVI].map((clerkId) => ({
        clerkId,
        name: "SDE",
        filters: {},
        createdAt: new Date(0),
      })),
    );
    await generateNotifications();
    const rows = await db.select().from(notificationsTable);
    vi.unstubAllEnvs();

    const alerted = (clerkId: string) =>
      rows
        .filter((r) => r.clerkId === clerkId)
        .map((r) => r.title.split(" at Acme")[0])
        .sort();
    expect(alerted(ASHA)).toEqual([FOR_ANYONE, FOR_FINAL_YEAR].sort());
    expect(alerted(RAVI)).toEqual([FOR_ANYONE, FOR_PRE_FINAL].sort());
  });
});

describe("nobody's profile leaks into anybody else's ranking", () => {
  const saveYear = async (as: string, graduationYear: number) => {
    vi.mocked(getAuth).mockReturnValue({
      userId: as,
    } as unknown as ReturnType<typeof getAuth>);
    const res = await fetch(`${baseUrl}/api/profile`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ graduationYear }),
    });
    expect(res.status).toBe(200);
  };

  it("one student saving their profile never re-ranks another's jobs", async () => {
    await saveYear(ASHA, FINAL_YEAR);
    const before = await scores(ASHA);
    await saveYear(RAVI, PRE_FINAL);
    await backfillRelevance(); // what every scheduled sync ends with
    expect(await scores(ASHA)).toEqual(before);
  });

  it("a corrected year re-ranks that student's jobs at once", async () => {
    await saveYear(RAVI, FINAL_YEAR);
    expect(await scores(RAVI)).toEqual(await scores(ASHA));
  });

  it("anonymous visitors and students with no year get no batch effect", async () => {
    const neutral = {
      [FOR_FINAL_YEAR]: 100,
      [FOR_PRE_FINAL]: 100,
      [FOR_ANYONE]: 100,
    };
    expect(await scores(null)).toEqual(neutral);
    expect(await scores(NO_YEAR)).toEqual(neutral);
  });
});
