import { eq, isNull, or } from "drizzle-orm";
import { jobsTable } from "@workspace/db";

/**
 * The jobs one viewer may see: everything from the sources, and their own
 * captures. With nobody signed in, the shared jobs alone.
 */
export function visibleTo(clerkId: string | null | undefined) {
  const shared = isNull(jobsTable.capturedBy);
  return clerkId ? or(shared, eq(jobsTable.capturedBy, clerkId)) : shared;
}
