import { describe, expect, it } from "vitest";
import { readableSalary } from "./salary";

describe("readableSalary", () => {
  it.each([
    ["monthly pay", 10_000, 15_000],
    ["a mix of monthly and annual", 6_000, 840_000],
    ["lakhs", 3, 3],
    ["one end only", undefined, 5_000],
  ])("drops both ends of %s", (_label, salaryMin, salaryMax) => {
    expect(readableSalary({ salaryMin, salaryMax }, "INR")).toEqual({});
  });

  it("keeps annual pay, from ₹1,00,000 up", () => {
    const range = { salaryMin: 100_000, salaryMax: 450_000 };
    expect(readableSalary(range, "INR")).toEqual(range);
  });

  it("reads 0 as not stated, not as a salary", () => {
    expect(readableSalary({ salaryMin: 0, salaryMax: 500_000 }, "INR")).toEqual(
      { salaryMin: undefined, salaryMax: 500_000 },
    );
  });

  it("applies the rupee floor to rupees only", () => {
    const range = { salaryMin: 60_000, salaryMax: 90_000 };
    expect(readableSalary(range, "USD")).toEqual(range);
  });
});
