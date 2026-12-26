import { useListJobs, useGetProfile } from "@workspace/api-client-react";
import type { Job, ListJobsParams } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApply } from "@/lib/apply";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Clock, ExternalLink } from "lucide-react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { CompanyMark } from "@/components/company-mark";
import { deadlineInfo, URGENCY_TEXT } from "@/lib/deadline";

function JobCard({
  job,
  onApply,
  isPending,
}: {
  job: Job;
  onApply: (jobId: string, applyUrl: string) => void;
  isPending: boolean;
}) {
  const company = job.company;
  const deadline = job.deadline ? deadlineInfo(job.deadline) : null;

  const salary =
    job.jobType === "internship" && job.stipend
      ? `₹${(job.stipend / 1000).toFixed(0)}k/mo`
      : job.salaryMin
        ? `₹${(job.salaryMin / 100000).toFixed(1)}L`
        : null;

  return (
    <div className="group flex flex-col gap-2.5 p-4 rounded-lg border border-border bg-card hover:bg-secondary/40 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <CompanyMark
            name={company?.name ?? job.title}
            logoUrl={company?.logoUrl}
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight truncate">
              {job.title}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {company?.name ?? "Unknown"}
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <Badge
            variant={job.jobType === "internship" ? "secondary" : "outline"}
            className="text-[10px] px-1.5 py-0 h-4"
          >
            {job.jobType === "internship" ? "Internship" : "Full time"}
          </Badge>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {job.location && (
          <span className="flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            {job.location}
          </span>
        )}
        <span>
          {(
            { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" } as Record<
              string,
              string
            >
          )[job.workMode] ?? job.workMode}
        </span>
        {salary && (
          <span className="font-medium text-foreground">{salary}</span>
        )}
      </div>

      <div className="flex items-center justify-between mt-0.5">
        {deadline ? (
          <span
            className={`text-xs font-medium ${URGENCY_TEXT[deadline.urgency]}`}
          >
            <Clock className="inline h-3 w-3 mr-0.5" />
            {deadline.label}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">No deadline</span>
        )}
        {job.applyUrl && (
          <Button
            size="sm"
            variant="outline"
            aria-label={`Apply to ${job.title} (opens the posting)`}
            className="h-7 gap-1 px-2.5 text-xs"
            disabled={isPending}
            onClick={() => onApply(job.id, job.applyUrl as string)}
          >
            Apply
            <ExternalLink className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

function JobCardSkeleton() {
  return (
    <div className="p-4 rounded-lg border border-border space-y-2.5">
      <div className="flex gap-2.5">
        <Skeleton className="h-7 w-7 rounded-md" />
        <div className="flex-1 space-y-1">
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="flex gap-3">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-12" />
      </div>
      <Skeleton className="h-3 w-20" />
    </div>
  );
}

/**
 * What "Recommended for you" asks the server for.
 *
 * `isFresherEligible` is the line that matters. Without it the card asked only
 * for active rows in the user's batch, which on a 277-row local snapshot
 * matched 269 of them and put "Senior Manager- Category", "Sales Manager",
 * "Sales Manager - II" and "Key Account Manager I" on screen — every one
 * already on the classifier's `not_relevant` track at score 0 — under a
 * heading reading "Filtered for 2027 batch". With the filter the same data
 * matches 31. The classifier runs on every row at ingest; the card was simply
 * not asking it.
 *
 * `eligibleBatch` narrows but cannot substitute: its condition is
 * "states no batch OR states this one", and most postings state none, so it
 * never excluded a non-engineering role.
 *
 * `sort: "relevance"` is the other half, and the filter alone is not enough
 * without it. The server default is `newest`, so on the same snapshot the
 * filtered card still opened with a score-45 row and a score-65 "Junior
 * Payroll Assistant" above a score-100 "Backend Engineering Intern" — six
 * eligible rows in date order rather than the six best. A heading reading
 * "Recommended for you" has to mean recommended. `relevance` orders by
 * `relevance_score DESC NULLS LAST` server-side, so the six shown are the six
 * best of the whole matching set, not the six most recent of it.
 *
 * Exported, and the object built here rather than inline in the component, so
 * both are assertable without rendering — the same shape every other frontend
 * test in this package uses.
 */
export function recommendedJobsParams(
  graduationYear: number | null | undefined,
): ListJobsParams {
  return {
    status: "active",
    isFresherEligible: true,
    hideApplied: true,
    sort: "relevance",
    limit: 6,
    ...(graduationYear ? { eligibleBatch: graduationYear } : {}),
  };
}

export function RecommendedJobs() {
  const { data: profile } = useGetProfile();
  const { apply, pending } = useApply();

  const { data, isLoading } = useListJobs(
    recommendedJobsParams(profile?.graduationYear),
  );
  const jobs = data?.data ?? [];

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold">
            Recommended for you
          </CardTitle>
          {data?.meta && (
            <span className="text-xs text-muted-foreground">
              {data.meta.total} matching
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {profile?.graduationYear
            ? `Filtered for ${profile.graduationYear} batch`
            : "All active opportunities"}
        </p>
      </CardHeader>
      <CardContent className="flex-1 pb-4">
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <JobCardSkeleton key={i} />
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="h-40 flex items-center justify-center rounded-lg border border-dashed border-border">
            <p className="text-sm text-muted-foreground text-center">
              No matching jobs yet.
              <br />
              <span className="text-xs">
                Complete your profile to improve recommendations.
              </span>
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {jobs.slice(0, 6).map((job) => (
              <JobCard
                key={job.id}
                job={job}
                onApply={apply}
                isPending={pending.has(job.id)}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
