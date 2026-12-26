import { useState } from "react";
import {
  getGetCompanyQueryKey,
  getListSavedSearchesQueryKey,
  useCreateSavedSearch,
  useDeleteSavedSearch,
  useGetCompany,
  useListSavedSearches,
} from "@workspace/api-client-react";
import type { SavedSearch } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { JobFiltersState } from "@/components/jobs/job-filters";
import { describeAlert, matchingParams, sameAlert } from "@/lib/job-alerts";
import { isDemoReadOnly } from "@/lib/demo";

/** Matches MAX_ALERTS in the API, which is what enforces it. */
const MAX_ALERTS = 10;

/**
 * Turns the filters on screen into an alert, and lists the alerts a student
 * has. The scheduled sync looks for matches and puts them in the bell
 * (api-server/src/notifications/generator.ts).
 */
export function JobAlerts({
  filters,
  search,
  onShow,
}: {
  filters: JobFiltersState;
  search: string;
  /** Put an alert's own filters back on the page. */
  onShow: (alert: SavedSearch) => void;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = getListSavedSearchesQueryKey();
  const {
    data: alerts,
    isError,
    refetch,
  } = useListSavedSearches({
    query: { queryKey, staleTime: 5 * 60 * 1000 },
  });
  const { data: company } = useGetCompany(filters.companyId, {
    query: {
      queryKey: getGetCompanyQueryKey(filters.companyId),
      enabled: filters.companyId !== "",
      staleTime: Infinity,
    },
  });
  const { mutateAsync: create, isPending: creating } = useCreateSavedSearch();
  const { mutateAsync: remove } = useDeleteSavedSearch();

  const wanted = matchingParams(filters, search);
  const current = alerts?.find((alert) => sameAlert(alert.filters, wanted));
  const name = describeAlert(filters, search, company?.name);
  const full = (alerts?.length ?? 0) >= MAX_ALERTS;
  // Nobody else can add these, so there is never a new one to announce.
  const ownCaptures = filters.sourcePlatform === "manual";

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const add = async (alert: Pick<SavedSearch, "name" | "filters">) => {
    try {
      await create({ data: { name: alert.name, filters: alert.filters } });
      await refresh();
      toast.success("Alert on", {
        description: "New matches will show in the bell.",
      });
    } catch (err) {
      if (isDemoReadOnly(err)) return;
      toast.error("Could not turn the alert on. Try again.");
      void refresh();
    }
  };

  const drop = async (alert: SavedSearch) => {
    try {
      await remove({ id: alert.id });
      toast("Alert removed", {
        action: { label: "Undo", onClick: () => void add(alert) },
      });
    } catch (err) {
      if (isDemoReadOnly(err)) return;
      toast.error("Could not remove the alert. Try again.");
    }
    await refresh();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1.5 px-2.5 text-xs"
          data-testid="job-alerts"
        >
          {current ? (
            <BellRing className="h-3.5 w-3.5" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          {current ? "Alert on" : "Alert me"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="w-[min(22rem,calc(100vw-24px))] p-0"
        aria-label="Job alerts"
      >
        <div className="space-y-3 p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold">Job alerts</p>
            <p className="text-xs text-muted-foreground">
              The best new matches show up in the bell at the top of the page.
              CareerRadar looks for new jobs about every six hours. It does not
              send email.
            </p>
          </div>
          <div className="space-y-2.5 rounded-lg bg-secondary/60 p-3">
            <p className="text-xs font-medium text-foreground">{name}</p>
            {ownCaptures ? (
              <p className="text-xs text-muted-foreground">
                Only you add these jobs, so there is nothing to wait for. Pick
                another source to be alerted.
              </p>
            ) : current ? (
              <p className="text-xs text-muted-foreground">
                This alert is on. Change the filters to make another.
              </p>
            ) : full ? (
              <p className="text-xs text-muted-foreground">
                You have {MAX_ALERTS} alerts, which is the most you can have.
                Remove one to add this.
              </p>
            ) : (
              <Button
                size="sm"
                className="h-8 w-full"
                disabled={creating || !alerts}
                onClick={() => void add({ name, filters: wanted })}
              >
                Alert me about new ones
              </Button>
            )}
          </div>
        </div>

        {isError ? (
          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">
              Could not load your alerts.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          </div>
        ) : alerts && alerts.length > 0 ? (
          <div className="border-t border-border py-2">
            <p className="px-4 pb-1 pt-1 text-xs text-muted-foreground">
              Your alerts
            </p>
            <ul className="max-h-60 overflow-y-auto">
              {alerts.map((alert) => (
                <li
                  key={alert.id}
                  className="flex items-center gap-1 pl-2 pr-2"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded-md px-2 py-2 text-left text-xs hover:bg-secondary"
                    title="Show these jobs"
                    onClick={() => {
                      onShow(alert);
                      setOpen(false);
                    }}
                  >
                    {alert.name}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground"
                    aria-label={`Remove alert: ${alert.name}`}
                    onClick={() => void drop(alert)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
