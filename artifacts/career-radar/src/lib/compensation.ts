import type { Job } from "@workspace/api-client-react";

const LAKH = 100_000;

/**
 * A posting's pay, written one way on every card and in the posting's own
 * currency. Before this the jobs list and the dashboard each formatted it:
 * one rounded ₹3.6L up to ₹4L, the other dropped the top of the range, and
 * both put ₹ on dollar salaries.
 */
export function compensationLabel(
  job: Pick<
    Job,
    "jobType" | "stipend" | "salaryMin" | "salaryMax" | "currency"
  >,
): string | null {
  const { stipend, salaryMin: min, salaryMax: max } = job;
  const money = (n: number) => formatAmount(n, job.currency ?? "INR");

  if (job.jobType === "internship" && stipend) return `${money(stipend)}/mo`;
  if (min && max && min !== max) return `${money(min)} – ${money(max)} PA`;
  if (min && max) return `${money(min)} PA`;
  if (max) return `Up to ${money(max)} PA`;
  if (min) return `${money(min)}+ PA`;
  return null;
}

/** ₹15,000, ₹3.6L, $180K. */
function formatAmount(amount: number, currency: string): string {
  if (currency === "INR") {
    return amount < LAKH
      ? `₹${amount.toLocaleString("en-IN")}`
      : `₹${Number((amount / LAKH).toFixed(1))}L`;
  }
  const compact = {
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  } as const;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      ...compact,
    }).format(amount);
  } catch {
    // Not an ISO code. Show it as given rather than guess a symbol.
    return `${currency} ${new Intl.NumberFormat("en-US", compact).format(amount)}`;
  }
}
