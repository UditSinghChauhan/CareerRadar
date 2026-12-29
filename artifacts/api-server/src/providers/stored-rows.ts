/**
 * Applies the ingest rules to rows stored before those rules existed.
 *
 * Changing ingest is not enough on its own. Dedupe compares a fixed set of
 * fields that does not include pay, so a re-synced posting keeps the salary
 * it was first stored with; and an aggregator posting that has dropped out of
 * the search results is not touched again until it ages out, up to 45 days
 * later.
 *
 * Runs with the global sweeps after every sync and is idempotent: once the
 * rows are right it matches nothing. Postings a user captured themselves
 * (`captured_by`) are theirs and are never changed.
 */

import { and, between, eq, inArray, isNull, or } from "drizzle-orm";
import { companiesTable, db, jobsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { MIN_ANNUAL_INR } from "./salary";
import { closeJobsByIds } from "./staleness";
import { isPlaceholderCompany } from "./text-quality";

export interface StoredRowRepair {
  /** Postings of placeholder employers, now closed. */
  closed: number;
  /** RemoteOK rows whose pay was labelled as rupees. */
  relabelled: number;
  /** Rows whose pay could not be a year's, now blank. */
  blanked: number;
}

export async function repairStoredRows(): Promise<StoredRowRepair> {
  const closed = await closePlaceholderEmployers();

  // Before the rupee floor below, or small dollar salaries would be blanked.
  const relabelled = await db
    .update(jobsTable)
    .set({ currency: "USD", updatedAt: new Date() })
    .where(
      and(
        isNull(jobsTable.capturedBy),
        eq(jobsTable.sourcePlatform, "remoteok"),
        eq(jobsTable.currency, "INR"),
      ),
    )
    .returning({ id: jobsTable.id });

  // readableSalary() as a predicate: either end stated, and under the floor.
  const blanked = await db
    .update(jobsTable)
    .set({ salaryMin: null, salaryMax: null, updatedAt: new Date() })
    .where(
      and(
        isNull(jobsTable.capturedBy),
        eq(jobsTable.currency, "INR"),
        or(
          between(jobsTable.salaryMin, 1, MIN_ANNUAL_INR - 1),
          between(jobsTable.salaryMax, 1, MIN_ANNUAL_INR - 1),
        ),
      ),
    )
    .returning({ id: jobsTable.id });

  const repair = {
    closed: closed.length,
    relabelled: relabelled.length,
    blanked: blanked.length,
  };
  logger.info(repair, "Stored rows checked against the ingest rules");
  return repair;
}

async function closePlaceholderEmployers(): Promise<string[]> {
  const employers = await db
    .select({ id: companiesTable.id, name: companiesTable.name })
    .from(companiesTable);
  const placeholders = employers.filter((c) => isPlaceholderCompany(c.name));
  if (placeholders.length === 0) return [];

  const jobs = await db
    .select({ id: jobsTable.id })
    .from(jobsTable)
    .where(
      and(
        isNull(jobsTable.capturedBy),
        eq(jobsTable.status, "active"),
        inArray(
          jobsTable.companyId,
          placeholders.map((c) => c.id),
        ),
      ),
    );
  return closeJobsByIds(jobs.map((j) => j.id));
}
