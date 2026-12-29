import { describe, expect, it } from "vitest";
import { compensationLabel } from "../compensation";

type Pay = Parameters<typeof compensationLabel>[0];
const label = (pay: Partial<Pay>) =>
  compensationLabel({ jobType: "full_time", ...pay });

describe("compensationLabel", () => {
  it.each([
    [{ salaryMin: 360_000, salaryMax: 450_000 }, "₹3.6L – ₹4.5L PA"],
    [{ salaryMin: 300_000, salaryMax: 300_000 }, "₹3L PA"],
    [{ salaryMax: 1_200_000 }, "Up to ₹12L PA"],
    [{ salaryMin: 500_000 }, "₹5L+ PA"],
  ])("writes rupees in lakhs: %o", (pay, expected) => {
    expect(label(pay)).toBe(expected);
  });

  it("writes an amount under a lakh in full, never as ₹0L", () => {
    expect(label({ salaryMin: 4_000 })).toBe("₹4,000+ PA");
  });

  it("writes other currencies in their own symbol", () => {
    expect(
      label({ salaryMin: 62_500, salaryMax: 210_000, currency: "USD" }),
    ).toBe("$62.5K – $210K PA");
    expect(label({ salaryMax: 90_000, currency: "EUR" })).toBe("Up to €90K PA");
  });

  it("shows a currency it cannot read as given", () => {
    expect(label({ salaryMin: 90_000, currency: "US$" })).toBe("US$ 90K+ PA");
  });

  it("shows an internship's stipend by the month", () => {
    expect(label({ jobType: "internship", stipend: 15_000 })).toBe(
      "₹15,000/mo",
    );
  });

  it("is null when nothing is listed", () => {
    expect(label({})).toBeNull();
    expect(label({ salaryMin: 0, salaryMax: 0 })).toBeNull();
    expect(label({ salaryMin: null, salaryMax: null })).toBeNull();
  });
});
