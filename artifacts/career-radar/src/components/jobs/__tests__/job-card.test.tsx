import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Job } from "@workspace/api-client-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JobCard } from "../job-card";

const show = (sourcePlatform: string | null, overrides: Partial<Job> = {}) =>
  render(
    <TooltipProvider>
      <JobCard
        job={
          {
            id: "j1",
            title: "SDE Intern",
            jobType: "internship",
            workMode: "remote",
            createdAt: "2026-01-01T00:00:00Z",
            sourceUrl: "https://example.test/job",
            sourcePlatform,
            ...overrides,
          } as Job
        }
        isBookmarked={false}
        onBookmarkToggle={() => {}}
      />
    </TooltipProvider>,
  );
const badge = () => screen.queryByRole("img", { name: /own careers board/ });

describe("the company's-own-board badge", () => {
  it.each(["greenhouse", "lever", "ashby", "smartrecruiters", "workday"])(
    "marks a posting from the company's %s board",
    (platform) => {
      show(platform);
      expect(badge()).toBeInTheDocument();
    },
  );

  it.each(["adzuna", "jsearch", "remotive", "manual", null])(
    "does not vouch for a posting from %s, although it has a link",
    (platform) => {
      show(platform);
      expect(badge()).toBeNull();
    },
  );
});

describe("the pay line", () => {
  it("shows a salary to the tenth of a lakh, not rounded to the next one", () => {
    show("adzuna", {
      jobType: "full_time",
      salaryMin: 360_000,
      salaryMax: 450_000,
      currency: "INR",
    });
    expect(screen.getByText("₹3.6L – ₹4.5L PA")).toBeInTheDocument();
  });

  it("shows RemoteOK's dollars as dollars", () => {
    show("remoteok", {
      jobType: "full_time",
      salaryMin: 180_000,
      salaryMax: 210_000,
      currency: "USD",
    });
    expect(screen.getByText("$180K – $210K PA")).toBeInTheDocument();
  });

  it("says so when the posting lists no pay", () => {
    show("adzuna", { jobType: "full_time" });
    expect(screen.getByText("Compensation not listed")).toBeInTheDocument();
  });
});
