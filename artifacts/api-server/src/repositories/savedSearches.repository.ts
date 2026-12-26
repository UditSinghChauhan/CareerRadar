import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  savedSearchesTable,
  type InsertSavedSearch,
  type SavedSearch,
} from "@workspace/db";

export const savedSearchesRepository = {
  async findAll(clerkId: string): Promise<SavedSearch[]> {
    return db
      .select()
      .from(savedSearchesTable)
      .where(eq(savedSearchesTable.clerkId, clerkId))
      .orderBy(desc(savedSearchesTable.createdAt));
  },

  /**
   * Every saved search, across every user. Phase 6.2's notification generator
   * runs on a schedule with no signed-in caller, so it has no clerkId to scope
   * by — it iterates users rather than serving one.
   *
   * Deliberately NOT reachable from any route: nothing in openapi.yaml calls
   * it, and every HTTP path into this repository goes through `findAll`, which
   * is clerk-scoped. Keep it that way.
   */
  async findAllForGeneration(): Promise<SavedSearch[]> {
    return db
      .select()
      .from(savedSearchesTable)
      .orderBy(desc(savedSearchesTable.createdAt));
  },

  async findById(id: string, clerkId: string): Promise<SavedSearch | null> {
    const [row] = await db
      .select()
      .from(savedSearchesTable)
      .where(
        and(
          eq(savedSearchesTable.id, id),
          eq(savedSearchesTable.clerkId, clerkId),
        ),
      );
    return row ?? null;
  },

  /**
   * Runs `work` with one student's alerts, one request at a time, so a double
   * click cannot create the same alert twice or go past the limit.
   */
  async withLock<T>(
    clerkId: string,
    work: (alerts: {
      all: () => SavedSearch[];
      insert: (
        data: Pick<InsertSavedSearch, "name" | "filters">,
      ) => Promise<SavedSearch>;
    }) => Promise<T>,
  ): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`alerts:${clerkId}`}))`,
      );
      const existing = await tx
        .select()
        .from(savedSearchesTable)
        .where(eq(savedSearchesTable.clerkId, clerkId));
      return work({
        all: () => existing,
        insert: async (data) => {
          const [row] = await tx
            .insert(savedSearchesTable)
            .values({ clerkId, ...data })
            .returning();
          return row!;
        },
      });
    });
  },

  /** Records how far an alert has looked, so the next pass starts there. */
  async markChecked(id: string, at: Date): Promise<void> {
    await db
      .update(savedSearchesTable)
      .set({ updatedAt: at })
      .where(eq(savedSearchesTable.id, id));
  },

  async delete(id: string, clerkId: string): Promise<boolean> {
    const result = await db
      .delete(savedSearchesTable)
      .where(
        and(
          eq(savedSearchesTable.id, id),
          eq(savedSearchesTable.clerkId, clerkId),
        ),
      )
      .returning({ id: savedSearchesTable.id });
    return result.length > 0;
  },
};
