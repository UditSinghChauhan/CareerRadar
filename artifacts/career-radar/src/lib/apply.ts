import { useCallback, useState } from "react";
import {
  getGetApplicationStatusMapQueryKey,
  getGetDailyQueueQueryKey,
  getGetDashboardSummaryQueryKey,
  getListApplicationsQueryKey,
  getListJobsQueryKey,
  useCreateApplication,
  useDeleteApplication,
  useGetApplicationStatusMap,
  useUpdateApplication,
} from "@workspace/api-client-react";
import type { Application } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isDemoReadOnly } from "@/lib/demo";

/** Long enough to come back from the posting and notice. */
const UNDO_MS = 10_000;

/** Refetches everything that shows, counts or hides an application. */
export function useRefreshApplications() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    for (const queryKey of [
      getGetDailyQueueQueryKey(),
      getGetApplicationStatusMapQueryKey(),
      getListApplicationsQueryKey(),
      getGetDashboardSummaryQueryKey(),
      getListJobsQueryKey(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [queryClient]);
}

/**
 * The toast after Apply. Opening a posting is not always applying to it, so
 * the log can be taken back: a new application is removed, and one that was
 * already saved goes back to Saved with its notes.
 */
export function useAppliedToast() {
  const refresh = useRefreshApplications();
  const { mutateAsync: remove } = useDeleteApplication();
  const { mutateAsync: update } = useUpdateApplication();

  return useCallback(
    (
      application: Pick<Application, "id">,
      { wasSaved, onUndone }: { wasSaved: boolean; onUndone?: () => void },
    ) => {
      const undo = async () => {
        const { id } = application;
        try {
          if (wasSaved) {
            await update({ id, data: { status: "saved", appliedDate: null } });
          } else {
            await remove({ id });
          }
        } catch {
          toast.error("Could not undo. Change it on the Applications page.");
          return;
        }
        onUndone?.();
        refresh();
      };
      toast.success("Logged as applied", {
        description: "Did not apply after all?",
        duration: UNDO_MS,
        action: { label: "Undo", onClick: () => void undo() },
      });
    },
    [refresh, remove, update],
  );
}

/** Apply from a plain card: open the posting, then log it. */
export function useApply() {
  const refresh = useRefreshApplications();
  const showApplied = useAppliedToast();
  const { mutateAsync: create } = useCreateApplication();
  const { data: statuses } = useGetApplicationStatusMap();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const apply = useCallback(
    (jobId: string, applyUrl: string) => {
      // Synchronous and first: a popup blocker swallows it after an await.
      window.open(applyUrl, "_blank", "noopener,noreferrer");
      const status = statuses?.[jobId];
      if (status && status !== "saved") return;

      void (async () => {
        setPending((prev) => new Set(prev).add(jobId));
        try {
          const application = await create({
            data: {
              jobId,
              status: "applied",
              appliedDate: new Date().toISOString(),
            },
          });
          showApplied(application, { wasSaved: status === "saved" });
          refresh();
        } catch (err) {
          if (isDemoReadOnly(err)) return;
          toast.error("Opened the posting, but could not log the application");
        } finally {
          setPending((prev) => {
            const next = new Set(prev);
            next.delete(jobId);
            return next;
          });
        }
      })();
    },
    [create, refresh, showApplied, statuses],
  );

  return { apply, pending, statuses };
}
