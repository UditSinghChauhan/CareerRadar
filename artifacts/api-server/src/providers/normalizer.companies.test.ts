import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const { getTestDb } = await import("../test/pglite");
  return { ...schema, db: await getTestDb(), pool: {} };
});

import { companiesTable, db } from "@workspace/db";
import { getTestDb, truncateAll } from "../test/pglite";
import { JobNormalizer } from "./normalizer";
import type { ProviderJob } from "./types";

/** What a company's own board sends: a slug, and no employer name. */
const boardJob = (companySlug: string, n = 1): ProviderJob => ({
  externalId: String(n),
  sourceProvider: "greenhouse",
  companySlug,
  title: "Software Engineer",
  sourceUrl: `https://boards.test/${companySlug}/${n}`,
});

const companies = () =>
  db
    .select({
      id: companiesTable.id,
      slug: companiesTable.slug,
      name: companiesTable.name,
    })
    .from(companiesTable);

describe("jobs from a company's own board", () => {
  beforeEach(async () => truncateAll(await getTestDb()));

  it("are kept when the company has no row yet, under its catalog name", async () => {
    const normalizer = new JobNormalizer();

    const first = await normalizer.normalize(boardJob("mongodb", 1));
    const second = await normalizer.normalize(boardJob("mongodb", 2));

    const [company, ...rest] = await companies();
    expect(rest).toEqual([]);
    expect(company).toMatchObject({ slug: "mongodb", name: "MongoDB" });
    expect(first?.companyId).toBe(company.id);
    expect(second?.companyId).toBe(company.id);
  });

  it("never rename a company that is already there", async () => {
    await db
      .insert(companiesTable)
      .values({ slug: "thoughtworks", name: "Thoughtworks" });

    // Not warmed up, so the row is found through the insert's conflict.
    expect(
      await new JobNormalizer().normalize(boardJob("thoughtworks")),
    ).not.toBeNull();
    expect(await companies()).toMatchObject([{ name: "Thoughtworks" }]);
  });

  it("are dropped when nothing names the company", async () => {
    expect(
      await new JobNormalizer().normalize(boardJob("no-such-company")),
    ).toBeNull();
    expect(await companies()).toEqual([]);
  });
});
