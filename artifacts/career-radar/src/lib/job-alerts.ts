import type {
  ListJobsParams,
  SavedSearchFilters,
} from "@workspace/api-client-react";
import {
  DEFAULT_FILTERS,
  LOCATION_BUCKETS,
  TRACK_OPTIONS,
  type JobFiltersState,
} from "@/components/jobs/job-filters";
import { SOURCE_LABELS } from "@/lib/sources";

const list = <T>(items: T[]) => (items.length > 0 ? items : undefined);

/**
 * The filters that decide which jobs match, as the API takes them. The Jobs
 * page asks for its list with these and an alert stores them, so an alert
 * looks for what was on the screen when it was made.
 */
export function matchingParams(
  filters: JobFiltersState,
  search: string,
): SavedSearchFilters & Pick<ListJobsParams, "search"> {
  return {
    search: search.trim() || undefined,
    companyId: filters.companyId || undefined,
    jobType: filters.jobType === "all" ? undefined : filters.jobType,
    locations: list(filters.locations),
    isIndia: filters.indiaOnly || undefined,
    isFresherEligible: filters.fresherOnly || undefined,
    relevanceTrack: list(filters.tracks),
    minRelevanceScore: filters.minScore || undefined,
    workModes: list(filters.workModes),
    batches: list(filters.batches),
    branches: list(filters.branches),
    skills: list(filters.skills),
    sourcePlatform: filters.sourcePlatform || undefined,
  };
}

/** The Jobs page as it was when the alert was made. */
export function filtersFromAlert(saved: SavedSearchFilters): JobFiltersState {
  return {
    ...DEFAULT_FILTERS,
    companyId: saved.companyId ?? "",
    jobType: saved.jobType ?? "all",
    locations: saved.locations ?? [],
    indiaOnly: saved.isIndia ?? false,
    fresherOnly: saved.isFresherEligible ?? false,
    tracks: (saved.relevanceTrack ?? []).filter((t) => t !== "not_relevant"),
    minScore: saved.minRelevanceScore ?? 0,
    workModes: saved.workModes ?? [],
    batches: saved.batches ?? [],
    branches: saved.branches ?? [],
    skills: saved.skills ?? [],
    sourcePlatform: saved.sourcePlatform ?? "",
  };
}

/** Whether two sets of filters ask for the same jobs, whatever the order. */
export function sameAlert(
  a: SavedSearchFilters,
  b: SavedSearchFilters,
): boolean {
  const key = (filters: SavedSearchFilters) =>
    JSON.stringify(
      Object.entries(filters)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => [
          name,
          Array.isArray(value) ? [...value].sort() : value,
        ])
        .sort(([x], [y]) => String(x).localeCompare(String(y))),
    );
  return key(a) === key(b);
}

function describePlaces(locations: string[]): string {
  const places = LOCATION_BUCKETS.filter(
    ({ key }) => key !== "unknown" && key !== "india_unspecified",
  );
  const chosen = places.filter(({ key }) => locations.includes(key));
  if (chosen.length === 0) return "";
  if (chosen.length === places.length) return "anywhere in India or remote";
  const names = chosen.map(({ label }) => label);
  const shown = names.slice(0, 2).join(", ");
  return names.length > 2 ? `${shown} +${names.length - 2}` : shown;
}

/** An alert in a student's words: "Internships for react · Pune, Remote". */
export function describeAlert(
  filters: JobFiltersState,
  search: string,
  companyName?: string,
): string {
  const [track, ...others] = filters.tracks;
  const only = others.length === 0 ? track : undefined;
  const role =
    filters.jobType === "internship" || only === "internship"
      ? "Internships"
      : only
        ? `${TRACK_OPTIONS.find(({ key }) => key === only)!.label} roles`
        : filters.jobType === "full_time"
          ? "Full-time roles"
          : filters.fresherOnly
            ? "Fresher roles"
            : "All roles";
  const what = [
    role,
    search.trim() && `for ${search.trim()}`,
    filters.companyId && companyName && `at ${companyName}`,
  ];
  const mode = { remote: "remote only", hybrid: "hybrid", onsite: "on-site" };
  return [
    what.filter(Boolean).join(" "),
    describePlaces(filters.locations),
    filters.indiaOnly && "India only",
    filters.workModes.map((m) => mode[m]).join(", "),
    filters.skills.join(", "),
    filters.branches.join(", "),
    filters.batches.length > 0 && `${filters.batches.join(", ")} batch`,
    filters.minScore > 0 && `score ${filters.minScore}+`,
    filters.sourcePlatform &&
      `from ${SOURCE_LABELS[filters.sourcePlatform] ?? filters.sourcePlatform}`,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 160);
}
