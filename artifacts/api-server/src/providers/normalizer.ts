/**
 * JobNormalizer
 * ─────────────
 * Converts a validated ProviderJob into a shape compatible with the DB
 * jobs table, resolving foreign keys (companyId, sourceId) from the DB.
 *
 * The normalizer does NOT write to the DB — it produces a plain object
 * that the persistence layer (deduplication + upsert) consumes.
 */

import { eq } from "drizzle-orm";
import {
  db,
  companiesTable,
  jobSourcesTable,
  type InsertJob,
} from "@workspace/db";
import { logger } from "../lib/logger";
import { normalizeLocation, toLocationColumns } from "../relevance/location";
import { classifyJob, toRelevanceColumns } from "../relevance/classifier";
import { catalogName } from "./catalog";
import type { ProviderJob } from "./types";
import { slugify } from "../lib/slugify";
import {
  cleanCompanyName,
  cleanLongText,
  cleanText,
  isPlaceholderCompany,
  UNKNOWN_COMPANY,
} from "./text-quality";
import { readableSalary } from "./salary";

export type NormalizedJob = InsertJob;

export class JobNormalizer {
  private companyCache = new Map<string, string>();
  private sourceCache = new Map<string, string>();
  /** In-flight company creations, keyed by slug — collapses concurrent inserts for the same new company. */
  private pendingCompanyCreates = new Map<string, Promise<string | null>>();

  /** Warm up caches to avoid repeated DB round-trips during a scheduler run. */
  async warmUp(): Promise<void> {
    const [companies, sources] = await Promise.all([
      db
        .select({ id: companiesTable.id, slug: companiesTable.slug })
        .from(companiesTable),
      db
        .select({ id: jobSourcesTable.id, name: jobSourcesTable.name })
        .from(jobSourcesTable),
    ]);

    companies.forEach((c) => this.companyCache.set(c.slug, c.id));
    sources.forEach((s) => this.sourceCache.set(s.name.toLowerCase(), s.id));

    logger.info(
      { companies: companies.length, sources: sources.length },
      "Normalizer cache warmed up",
    );
  }

  /**
   * Resolve a company slug to a DB id, auto-creating the company row when
   * it doesn't exist yet and a display name is available. Aggregators
   * (RemoteOK, Remotive, Adzuna, JSearch) send the employer's name with each
   * job. A company's own board sends none, so its name comes from the catalog.
   * An existing row keeps the name it has.
   * Concurrent lookups for the same new slug collapse onto one insert.
   */
  private async resolveCompanyId(
    slug: string,
    nameFromJob?: string,
  ): Promise<string | null> {
    const cached = this.companyCache.get(slug);
    if (cached) return cached;

    const companyName = nameFromJob ?? catalogName(slug);
    if (!companyName) return null;

    const pending = this.pendingCompanyCreates.get(slug);
    if (pending) return pending;

    const creation = (async () => {
      try {
        const [inserted] = await db
          .insert(companiesTable)
          .values({ slug, name: companyName })
          .onConflictDoNothing({ target: companiesTable.slug })
          .returning({ id: companiesTable.id });

        if (inserted) {
          this.companyCache.set(slug, inserted.id);
          return inserted.id;
        }

        // Row already existed (race with a concurrent insert) — fetch it.
        const [existing] = await db
          .select({ id: companiesTable.id })
          .from(companiesTable)
          .where(eq(companiesTable.slug, slug));

        if (existing) {
          this.companyCache.set(slug, existing.id);
          return existing.id;
        }

        return null;
      } catch (err) {
        logger.error(
          { err, slug, companyName },
          "Failed to auto-create company",
        );
        return null;
      } finally {
        this.pendingCompanyCreates.delete(slug);
      }
    })();

    this.pendingCompanyCreates.set(slug, creation);
    return creation;
  }

  /**
   * Normalize a ProviderJob into an InsertJob.
   * Returns null if the employer is a placeholder ("Test"), or if the company
   * slug can't be resolved (unknown, and neither the job nor the catalog names
   * it).
   */
  async normalize(raw: ProviderJob): Promise<NormalizedJob | null> {
    const job = cleanProviderText(raw);
    if (job.companyName && isPlaceholderCompany(job.companyName)) {
      logger.info(
        { companyName: job.companyName, provider: job.sourceProvider },
        "Skipping job: the employer is a placeholder, not a company",
      );
      return null;
    }

    const companyId = await this.resolveCompanyId(
      job.companySlug,
      job.companyName,
    );
    if (!companyId) {
      logger.warn(
        { companySlug: job.companySlug, provider: job.sourceProvider },
        "Skipping job — companySlug is not in the DB, and neither the job nor the catalog names it.",
      );
      return null;
    }

    const sourceId =
      this.sourceCache.get(job.sourceProvider.toLowerCase()) ?? null;

    const workMode = job.workMode ?? "onsite";
    const jobType = job.jobType ?? "full_time";
    const currency = job.currency ?? "INR";

    // Phase 2.0: the six normalised location columns, derived here at write
    // time. `job.country` is the value THIS provider emitted for THIS job,
    // which is a legitimate hint (Adzuna's /in/ endpoint, JSearch's
    // job_country). The stored jobs.country column is never read — see
    // relevance/location.ts.
    const location = toLocationColumns(
      normalizeLocation(job.location, job.country, {
        // RemoteOK / Jobicy are remote-only boards and JSearch has
        // job_is_remote; the location string alone under-reports remote.
        providerRemote: workMode === "remote",
      }),
    );

    // Phase 2.1: track + score from the same deterministic rules the backfill
    // uses, so a freshly synced row and a backfilled one cannot disagree.
    // Reads the location columns computed just above — never `job.country`.
    const postedDate = job.postedDate ?? new Date();
    const relevance = toRelevanceColumns(
      classifyJob({
        title: job.title,
        description: job.description,
        requirements: job.requirements,
        jobType,
        isIndia: location.isIndia,
        isRemote: location.isRemote,
        eligibleBatch: job.eligibleBatch,
        deadline: job.deadline,
        postedDate,
      }),
    );

    return {
      companyId,
      sourceId: sourceId ?? undefined,
      title: job.title,
      department: job.department,
      location: job.location,
      country: job.country,
      ...location,
      ...relevance,
      workMode,
      jobType,
      description: job.description,
      requirements: job.requirements,
      applyUrl: job.applyUrl,
      sourceUrl: job.sourceUrl,
      sourcePlatform: job.sourceProvider,
      postedDate,
      deadline: job.deadline,
      ...readableSalary(job, currency),
      stipend: job.stipend,
      currency,
      eligibleBatch: job.eligibleBatch ?? [],
      eligibleBranches: job.eligibleBranches ?? [],
      requiredSkills: job.requiredSkills ?? [],
      benefits: job.benefits ?? [],
      status: "active",
    };
  }
}

/**
 * Repair what aggregators hand us before it reaches the board (see
 * text-quality.ts). When the employer's name changes, the slug follows it,
 * so the job joins the right company row and never the broken one. Jobs
 * from a company's own board carry no companyName and keep their slug.
 */
export function cleanProviderText(job: ProviderJob): ProviderJob {
  const cleaned: ProviderJob = {
    ...job,
    title: cleanText(job.title),
    description:
      job.description === undefined
        ? undefined
        : cleanLongText(job.description),
  };
  if (job.companyName !== undefined) {
    const name = cleanCompanyName(job.companyName) ?? UNKNOWN_COMPANY;
    if (name !== job.companyName) {
      cleaned.companyName = name;
      cleaned.companySlug = slugify(name);
    }
  }
  return cleaned;
}

/** Singleton — shared across the scheduler run. */
export const jobNormalizer = new JobNormalizer();
