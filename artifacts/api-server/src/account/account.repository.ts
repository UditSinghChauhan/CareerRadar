import { asc, eq, getTableColumns, inArray } from "drizzle-orm";
import {
  applicationsTable,
  bookmarksTable,
  companiesTable,
  db,
  jobDismissalsTable,
  jobMatchScoresTable,
  jobsTable,
  notificationsTable,
  profilesTable,
  savedSearchesTable,
  settingsTable,
} from "@workspace/db";
import { jobColumns } from "../repositories/columns";

/** Enough of a job to recognise it after the posting itself is gone. */
const job = {
  title: jobsTable.title,
  company: companiesTable.name,
  location: jobsTable.location,
  url: jobsTable.applyUrl,
};

/** Everything CareerRadar holds about one student, as they would read it. */
export async function exportAccount(clerkId: string) {
  const mine = db
    .select({ id: profilesTable.id })
    .from(profilesTable)
    .where(eq(profilesTable.clerkId, clerkId));

  const [
    [profile],
    [settings],
    applications,
    bookmarks,
    dismissedJobs,
    aiMatches,
    savedSearches,
    notifications,
    capturedJobs,
  ] = await Promise.all([
    db.select().from(profilesTable).where(eq(profilesTable.clerkId, clerkId)),
    db.select().from(settingsTable).where(eq(settingsTable.clerkId, clerkId)),
    db
      .select({ ...getTableColumns(applicationsTable), job })
      .from(applicationsTable)
      .innerJoin(jobsTable, eq(applicationsTable.jobId, jobsTable.id))
      .innerJoin(companiesTable, eq(jobsTable.companyId, companiesTable.id))
      .where(eq(applicationsTable.clerkId, clerkId))
      .orderBy(asc(applicationsTable.createdAt)),
    db
      .select({ ...getTableColumns(bookmarksTable), job })
      .from(bookmarksTable)
      .innerJoin(jobsTable, eq(bookmarksTable.jobId, jobsTable.id))
      .innerJoin(companiesTable, eq(jobsTable.companyId, companiesTable.id))
      .where(eq(bookmarksTable.clerkId, clerkId))
      .orderBy(asc(bookmarksTable.createdAt)),
    db
      .select({ ...getTableColumns(jobDismissalsTable), job })
      .from(jobDismissalsTable)
      .innerJoin(jobsTable, eq(jobDismissalsTable.jobId, jobsTable.id))
      .innerJoin(companiesTable, eq(jobsTable.companyId, companiesTable.id))
      .where(inArray(jobDismissalsTable.profileId, mine))
      .orderBy(asc(jobDismissalsTable.createdAt)),
    db
      .select({ ...getTableColumns(jobMatchScoresTable), job })
      .from(jobMatchScoresTable)
      .innerJoin(jobsTable, eq(jobMatchScoresTable.jobId, jobsTable.id))
      .innerJoin(companiesTable, eq(jobsTable.companyId, companiesTable.id))
      .where(inArray(jobMatchScoresTable.profileId, mine))
      .orderBy(asc(jobMatchScoresTable.computedAt)),
    db
      .select()
      .from(savedSearchesTable)
      .where(eq(savedSearchesTable.clerkId, clerkId))
      .orderBy(asc(savedSearchesTable.createdAt)),
    db
      .select()
      .from(notificationsTable)
      .where(eq(notificationsTable.clerkId, clerkId))
      .orderBy(asc(notificationsTable.createdAt)),
    db
      .select({ ...jobColumns, company: companiesTable.name })
      .from(jobsTable)
      .innerJoin(companiesTable, eq(jobsTable.companyId, companiesTable.id))
      .where(eq(jobsTable.capturedBy, clerkId))
      .orderBy(asc(jobsTable.createdAt)),
  ]);

  return {
    exportedAt: new Date(),
    profile: profile ?? null,
    settings: settings ?? null,
    applications,
    bookmarks,
    dismissedJobs,
    aiMatches,
    savedSearches,
    notifications,
    capturedJobs,
  };
}

/**
 * Tables that name a student by Clerk id, so nothing cascades to them.
 * Dismissed jobs and AI matches hang off the profile and go with it.
 */
const TABLES_BY_CLERK_ID = [
  applicationsTable,
  bookmarksTable,
  savedSearchesTable,
  notificationsTable,
  settingsTable,
  profilesTable,
];

/** All or nothing: a failure part way leaves the account as it was. */
export async function deleteAccountRows(clerkId: string): Promise<void> {
  await db.transaction(async (tx) => {
    // First: a captured job takes the rows that point at it along.
    await tx.delete(jobsTable).where(eq(jobsTable.capturedBy, clerkId));
    for (const table of TABLES_BY_CLERK_ID) {
      await tx.delete(table).where(eq(table.clerkId, clerkId));
    }
  });
}
