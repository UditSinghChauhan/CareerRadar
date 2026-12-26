import { useGetDashboardCompanies } from "@workspace/api-client-react";
import type { DashboardCompaniesCompaniesItem } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ExternalLink } from "lucide-react";
import { Link } from "wouter";
import { CompanyMark } from "@/components/company-mark";

function CompanyCard({
  company,
}: {
  company: DashboardCompaniesCompaniesItem;
}) {
  const { id, name, logoUrl, website, openRoles } = company;
  return (
    <div className="group flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-secondary/40 transition-colors">
      <CompanyMark name={name} logoUrl={logoUrl} size="lg" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium leading-tight">{name}</p>
        {openRoles === 0 ? (
          <p className="text-xs text-muted-foreground">
            No fresher roles open now
          </p>
        ) : (
          <Link
            href={`/jobs?company=${id}`}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {openRoles} open fresher role{openRoles === 1 ? "" : "s"}
          </Link>
        )}
      </div>
      {website && (
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${name} website`}
          className="text-muted-foreground transition-opacity hover:text-foreground md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}

const GRID = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2";

export function DreamCompanies() {
  const { data, isLoading, isError } = useGetDashboardCompanies();
  const companies = data?.companies ?? [];
  // Until the answer is in, the card does not claim a list is the student's.
  const own = data?.bookmarked === true;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">
          {own ? "Dream companies" : "Top companies hiring"}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {own
            ? "Companies whose jobs you bookmarked. Today’s ten ranks them higher."
            : "Bookmark a job and its company is tracked here instead."}
        </p>
      </CardHeader>
      <CardContent className="pb-4">
        {isLoading ? (
          <div className={GRID}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 p-3 rounded-lg border border-border"
              >
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : companies.length === 0 ? (
          <div className="h-24 flex items-center justify-center rounded-lg border border-dashed border-border">
            <p className="text-sm text-muted-foreground">
              {isError
                ? "Could not load companies. Refresh to try again."
                : "No companies to show yet."}
            </p>
          </div>
        ) : (
          <div className={GRID}>
            {companies.map((company) => (
              <CompanyCard key={company.id} company={company} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
