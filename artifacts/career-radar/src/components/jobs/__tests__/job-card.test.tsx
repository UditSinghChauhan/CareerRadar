import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Job } from "@workspace/api-client-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JobCard } from "../job-card";

const show = (sourcePlatform: string | null) =>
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
