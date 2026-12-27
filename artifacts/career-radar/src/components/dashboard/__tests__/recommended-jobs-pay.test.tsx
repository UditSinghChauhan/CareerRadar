import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Job } from "@workspace/api-client-react";

/**
 * The dashboard card and the jobs list each had their own salary format: one
 * posting read "₹3.6L" here and "₹4L – ₹5L PA" there, and dollars read as
 * rupees in both.
 */
const { jobs } = vi.hoisted(() => ({ jobs: [] as Job[] }));

vi.mock("@/lib/apply", () => ({
  useApply: () => ({ apply: () => {}, pending: new Set() }),
}));
vi.mock("@workspace/api-client-react", () => ({
  useGetProfile: () => ({ data: undefined }),
  useListJobs: () => ({ data: { data: jobs }, isLoading: false }),
}));

import { RecommendedJobs } from "../recommended-jobs";

const job = (id: string, pay: Partial<Job>) =>
  ({
    id,
    title: `Engineer ${id}`,
    jobType: "full_time",
    workMode: "remote",
    ...pay,
  }) as Job;

describe("pay on Recommended for you", () => {
  it("reads the same as on the jobs list, in the posting's own currency", () => {
    jobs.push(
      job("a", { salaryMin: 360_000, salaryMax: 450_000, currency: "INR" }),
      job("b", { salaryMin: 180_000, salaryMax: 210_000, currency: "USD" }),
    );
    render(<RecommendedJobs />);
    expect(screen.getByText("₹3.6L – ₹4.5L PA")).toBeInTheDocument();
    expect(screen.getByText("$180K – $210K PA")).toBeInTheDocument();
  });
});
