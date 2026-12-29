import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

import { companiesTable, db, jobsTable } from "@workspace/db";
import { getTestDb, truncateAll } from "../../test/pglite";
import { deduplicationService } from "../deduplication";
import { JobNormalizer } from "../normalizer";
import { SmartRecruitersProvider } from "./provider";

const API = "https://api.smartrecruiters.com/v1/companies/Swiggy/postings";
const CONFIG = {
  companySlug: "swiggy",
  providerName: "smartrecruiters",
  providerId: "Swiggy",
};

const posting = (n: number, country = "in") => ({
  id: String(n),
  name: `Software Engineer ${n}`,
  location: { city: "Bengaluru", country, remote: false },
  releasedDate: "2026-10-01T09:00:00.000Z",
  ref: `${API}/${n}`,
});

/** Serves `all` the way the API does: at most 100 at a time, from `offset`. */
function serve(all: ReturnType<typeof posting>[]) {
  const fetchMock = vi.fn(async (url: string | URL | Request) => {
    const query = new URL(String(url)).searchParams;
    const offset = Number(query.get("offset"));
    return Response.json({
      totalFound: all.length,
      content: all.slice(offset, offset + Number(query.get("limit"))),
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("SmartRecruiters", () => {
  const provider = new SmartRecruitersProvider();

  it("links to the page a student can apply on, with the real posting date", async () => {
    serve([posting(1)]);

    expect(await provider.fetchJobs(CONFIG)).toMatchObject([
      {
        applyUrl: "https://jobs.smartrecruiters.com/Swiggy/1",
        sourceUrl: `${API}/1`,
        postedDate: new Date("2026-10-01T09:00:00.000Z"),
        location: "Bengaluru, India",
        country: "India",
      },
    ]);
  });

  it("reads every page, or the sweep would close the jobs it didn't see", async () => {
    const fetchMock = serve(Array.from({ length: 230 }, (_, n) => posting(n)));

    const jobs = await provider.fetchJobs(CONFIG);

    expect(new Set(jobs.map((j) => j.externalId)).size).toBe(230);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps only the country asked for", async () => {
    serve([posting(1), posting(2, "us")]);

    const jobs = await provider.fetchJobs({
      ...CONFIG,
      extra: { filterCountry: "India" },
    });

    expect(jobs.map((j) => j.externalId)).toEqual(["1"]);
  });

  describe("a job stored before this", () => {
    beforeEach(async () => truncateAll(await getTestDb()));

    it("gets the working link and the real date, on the same row", async () => {
      const [swiggy] = await db
        .insert(companiesTable)
        .values({ name: "Swiggy", slug: "swiggy" })
        .returning();
      const [stored] = await db
        .insert(jobsTable)
        .values({
          companyId: swiggy.id,
          title: "Software Engineer 1",
          jobType: "full_time",
          workMode: "onsite",
          location: "Bengaluru, in",
          sourcePlatform: "smartrecruiters",
          sourceUrl: `${API}/1`,
          applyUrl: `${API}/1`,
          postedDate: new Date("2026-12-29T09:55:37.647Z"),
          status: "active",
        })
        .returning();
      serve([posting(1)]);

      const [raw] = await provider.fetchJobs(CONFIG);
      const job = await new JobNormalizer().normalize({
        ...raw,
        companyName: "Swiggy",
      });
      await deduplicationService.upsertBatch([job!]);

      expect(await db.select().from(jobsTable)).toMatchObject([
        {
          id: stored.id,
          applyUrl: "https://jobs.smartrecruiters.com/Swiggy/1",
          postedDate: new Date("2026-10-01T09:00:00.000Z"),
          locationCity: "Bengaluru",
          isIndia: true,
        },
      ]);
    });
  });
});
