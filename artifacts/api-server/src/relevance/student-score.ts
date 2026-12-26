/**
 * The relevance score as one student sees it.
 * ────────────────────────────────────────────
 * `jobs.relevance_score` is the same for everyone. What a posting's batch text
 * adds or takes away depends on the reader's graduation year, so the
 * classifier stores the finished score per year in `relevance_by_batch` and
 * the expressions below pick the reader's entry. The rules stay in
 * classifier.ts: nothing here knows what a batch is worth.
 *
 * Every read that ranks, filters or shows a score uses these, with the same
 * year, so a job's position, its number and its reasons cannot disagree.
 *
 * `null` means "nobody in particular" (an anonymous visitor, or a student who
 * has not said when they graduate) and yields the plain column, so the feed's
 * index on it still applies.
 */

import { eq, sql, type SQL } from "drizzle-orm";
import { db, jobsTable, profilesTable } from "@workspace/db";
import type { BatchScore } from "./classifier";

function entry(year: number, key: keyof BatchScore): SQL {
  return sql`(${jobsTable.relevanceByBatch} -> ${String(year)}::text ->> ${key}::text)`;
}

/** 0–100, or null for a row the classifier has not reached. */
export function studentScore(year: number | null): SQL<number | null> {
  return year === null
    ? sql<number | null>`${jobsTable.relevanceScore}`
    : sql<
        number | null
      >`coalesce(${entry(year, "score")}::integer, ${jobsTable.relevanceScore})`;
}

/** The stored reasons, plus the batch one when this year has it. */
export function studentSignals(year: number | null): SQL<string[]> {
  return year === null
    ? sql<string[]>`${jobsTable.relevanceSignals}`
    : sql<
        string[]
      >`array_remove(array_append(${jobsTable.relevanceSignals}, ${entry(year, "signal")}), null::text)`;
}

export interface Student {
  profileId: string;
  graduationYear: number | null;
}

/** Null until the profile row exists, which GET /api/profile creates. */
export async function findStudent(clerkId: string): Promise<Student | null> {
  const [row] = await db
    .select({
      profileId: profilesTable.id,
      graduationYear: profilesTable.graduationYear,
    })
    .from(profilesTable)
    .where(eq(profilesTable.clerkId, clerkId));
  return row ?? null;
}
