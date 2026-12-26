import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SavedSearch } from "@workspace/api-client-react";
import {
  DEFAULT_FILTERS,
  type JobFiltersState,
} from "@/components/jobs/job-filters";
import { JobAlerts } from "@/components/jobs/job-alerts";
import {
  describeAlert,
  filtersFromAlert,
  matchingParams,
  sameAlert,
} from "@/lib/job-alerts";

const internships: JobFiltersState = {
  ...DEFAULT_FILTERS,
  jobType: "internship",
  locations: ["Pune", "NCR", "remote"],
};

describe("what an alert stores", () => {
  it("comes back as the filters it was made from", () => {
    const filters: JobFiltersState = {
      ...internships,
      tracks: ["new_grad"],
      minScore: 80,
      workModes: ["remote"],
      batches: [2027],
      branches: ["CSE"],
      skills: ["React"],
      sourcePlatform: "lever",
      companyId: "6a0d1c1e-0000-4000-8000-000000000000",
      indiaOnly: true,
    };
    expect(filtersFromAlert(matchingParams(filters, ""))).toEqual(filters);
  });

  it("is the same alert whatever order the cities were picked in", () => {
    const reordered = { ...internships, locations: ["remote", "NCR", "Pune"] };
    const a = matchingParams(internships, " react ");
    expect(sameAlert(a, matchingParams(reordered, "react"))).toBe(true);
    expect(sameAlert(a, matchingParams(reordered, "vue"))).toBe(false);
  });

  it.each<[Partial<JobFiltersState>, string, string | undefined, string]>([
    [
      { locations: ["Pune"] },
      "react",
      undefined,
      "Fresher roles for react · Pune",
    ],
    [
      { jobType: "internship", locations: ["NCR", "Pune", "remote"] },
      "",
      undefined,
      "Internships · Delhi NCR, Pune +1",
    ],
    [
      { companyId: "c", locations: [], tracks: ["new_grad"], minScore: 80 },
      "",
      "Razorpay",
      "New grad roles at Razorpay · score 80+",
    ],
    [{ fresherOnly: false, locations: [] }, "", undefined, "All roles"],
  ])("reads as a student would say it", (filters, search, company, words) => {
    expect(
      describeAlert({ ...DEFAULT_FILTERS, ...filters }, search, company),
    ).toBe(words);
  });
});

describe("the Alert me button", () => {
  let alerts: SavedSearch[];
  const onShow = vi.fn();

  beforeEach(() => {
    alerts = [];
    onShow.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as SavedSearch;
          const alert = { ...body, id: `a${alerts.length}`, clerkId: "me" };
          alerts = [{ ...alert, createdAt: "2026-12-26T00:00:00Z" }, ...alerts];
          return Response.json(alerts[0], { status: 201 });
        }
        if (init?.method === "DELETE") {
          alerts = alerts.filter(({ id }) => !url.endsWith(id));
          return new Response(null, { status: 204 });
        }
        return Response.json(alerts);
      }),
    );
  });

  const show = (filters = internships) =>
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <JobAlerts filters={filters} search="" onShow={onShow} />
      </QueryClientProvider>,
    );
  const made = (n: number): SavedSearch[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `m${i}`,
      clerkId: "me",
      name: `Roles for ${i}`,
      filters: { search: String(i) },
      createdAt: "2026-12-26T00:00:00Z",
    }));

  it("turns the filters on screen into an alert, says where it shows, and removes it", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Alert me" }));
    expect(screen.getByText(/in the bell at the top/)).toBeVisible();
    expect(screen.getByText(/does not send email/)).toBeVisible();

    const add = screen.getByRole("button", { name: "Alert me about new ones" });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    await screen.findByText(/This alert is on/);
    expect(alerts[0]).toMatchObject({
      name: "Internships · Delhi NCR, Pune +1",
      filters: { jobType: "internship", isFresherEligible: true },
    });

    await user.click(screen.getByRole("button", { name: /^Remove alert/ }));
    await screen.findByRole("button", { name: "Alert me about new ones" });
    expect(alerts).toEqual([]);
  });

  it("puts an alert's jobs back on the page", async () => {
    alerts = made(1);
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Alert me" }));
    await user.click(
      await screen.findByRole("button", { name: "Roles for 0" }),
    );
    expect(onShow).toHaveBeenCalledWith(alerts[0]);
  });

  it("says why an eleventh alert cannot be made", async () => {
    alerts = made(10);
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Alert me" }));
    await screen.findByText(/Remove one to add this/);
    expect(
      screen.queryByRole("button", { name: "Alert me about new ones" }),
    ).toBeNull();
  });
});
