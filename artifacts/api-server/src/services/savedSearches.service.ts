import { isDeepStrictEqual } from "node:util";
import type { SavedSearch } from "@workspace/db";
import { savedSearchesRepository } from "../repositories/savedSearches.repository";

/** Each alert is one more query on every scheduled pass, and more to read. */
export const MAX_ALERTS = 10;

type Filters = Record<string, unknown>;

/**
 * Filters as they are compared and stored: no empty entries, and lists in one
 * order. Choosing Pune then Delhi asks for the same jobs as Delhi then Pune.
 */
function canonical(filters: Filters): Filters {
  return Object.fromEntries(
    Object.entries(filters).flatMap(([key, value]) => {
      if (Array.isArray(value)) {
        const items = [...new Set(value)].sort();
        return items.length > 0 ? [[key, items]] : [];
      }
      const text = typeof value === "string" ? value.trim() : value;
      return text === "" || text === false || text == null ? [] : [[key, text]];
    }),
  );
}

export type CreateAlertResult =
  | { outcome: "created" | "exists"; search: SavedSearch }
  | { outcome: "limit" };

export const savedSearchesService = {
  async list(clerkId: string) {
    return savedSearchesRepository.findAll(clerkId);
  },

  async create(
    clerkId: string,
    data: { name: string; filters: Filters },
  ): Promise<CreateAlertResult> {
    const filters = canonical(data.filters);
    return savedSearchesRepository.withLock(clerkId, async (alerts) => {
      const existing = alerts
        .all()
        .find((alert) =>
          isDeepStrictEqual(canonical(alert.filters as Filters), filters),
        );
      if (existing) return { outcome: "exists", search: existing };
      if (alerts.all().length >= MAX_ALERTS) return { outcome: "limit" };
      const search = await alerts.insert({ name: data.name.trim(), filters });
      return { outcome: "created", search };
    });
  },

  async delete(id: string, clerkId: string) {
    return savedSearchesRepository.delete(id, clerkId);
  },
};
