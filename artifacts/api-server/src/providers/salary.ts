/**
 * Whether a provider's salary figures can be shown as a year's pay.
 *
 * `jobs.salary_min` / `salary_max` are annual, but Adzuna passes on the bare
 * number an advert gave and never says what period it covers. Live rows held
 * monthly pay (10,000 to 15,000 for "₹10,000–₹15,000 per month"), lakhs
 * (3 to 3) and a mix of both ends (6,000 to 840,000), which the board showed
 * as "₹0L – ₹8L PA".
 *
 * Under ₹1,00,000 the period cannot be told from the number: 36,000 to
 * 48,000 may be a month's pay or a small stipend already multiplied by
 * twelve. So nothing is converted. One end below the floor makes the whole
 * range unreadable, and the posting says its pay is not listed.
 */

/** Below this, a rupee figure with no stated period is not read as annual. */
export const MIN_ANNUAL_INR = 100_000;

export interface AnnualSalary {
  salaryMin?: number;
  salaryMax?: number;
}

/** The range to store, or neither end when it cannot be a year's pay. */
export function readableSalary(
  { salaryMin, salaryMax }: AnnualSalary,
  currency: string,
): AnnualSalary {
  // Feeds send 0 for "not stated".
  const min = salaryMin || undefined;
  const max = salaryMax || undefined;
  const lowest = Math.min(min ?? Infinity, max ?? Infinity);
  if (currency === "INR" && lowest < MIN_ANNUAL_INR) return {};
  return { salaryMin: min, salaryMax: max };
}
