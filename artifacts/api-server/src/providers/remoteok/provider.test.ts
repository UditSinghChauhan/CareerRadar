import { afterEach, describe, expect, it, vi } from "vitest";
import remoteOk from "./provider";

afterEach(() => vi.unstubAllGlobals());

describe("RemoteOkProvider", () => {
  it("marks pay as US dollars, which is how RemoteOK states it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json([
          { legal: "API terms" },
          {
            id: "1",
            company: "Example Co",
            position: "Software Engineer",
            url: "https://example.test/1",
            salary_min: 180_000,
            salary_max: 210_000,
          },
        ]),
      ),
    );

    const [job] = await remoteOk.fetchJobs({
      companySlug: "__remoteok__",
      providerName: "remoteok",
      providerId: "all",
    });

    expect(job).toMatchObject({
      salaryMin: 180_000,
      salaryMax: 210_000,
      currency: "USD",
    });
  });
});
