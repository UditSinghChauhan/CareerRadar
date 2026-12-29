import { describe, it, expect } from "vitest";
import { catalogName } from "./catalog";
import { getAllConfigs, getEnabledConfigs, RETIRED_BOARDS } from "./config";

const key = (c: { providerName: string; companySlug: string }) =>
  `${c.providerName}:${c.companySlug}`;

describe("provider configs", () => {
  it("never syncs a board it also closes, or each run would reopen and close the same jobs", () => {
    const enabled = new Set(getEnabledConfigs().map(key));
    expect(RETIRED_BOARDS.map(key).filter((k) => enabled.has(k))).toEqual([]);
  });

  it("has a name for every company whose own board it syncs, or none of its jobs could be saved", () => {
    const unnamed = getEnabledConfigs()
      // "__adzuna__" and the like cover many employers, named job by job.
      .filter((c) => !c.companySlug.startsWith("__"))
      .filter((c) => !catalogName(c.companySlug));
    expect(unnamed.map(key)).toEqual([]);
  });

  it("lists each company and provider pair once", () => {
    const keys = getAllConfigs().map(key);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });

  it("follows Thoughtworks to Ashby and stops asking Greenhouse for Postman", () => {
    const enabled = getEnabledConfigs().map(key);
    expect(enabled).toContain("ashby:thoughtworks");
    expect(enabled).not.toContain("greenhouse:thoughtworks");
    expect(enabled).not.toContain("greenhouse:postman");
  });
});
