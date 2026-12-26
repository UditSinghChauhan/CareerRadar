import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompanyFilter } from "../company-filter";
import { DEFAULT_LOCATIONS, locationsFor } from "../job-filters";

describe("the cities Jobs opens with", () => {
  it("follows the student's answer, and keeps postings that name no city", () => {
    expect(locationsFor(["Chennai", "MMR"])).toEqual([
      "MMR",
      "Chennai",
      "india_unspecified",
    ]);
    expect(locationsFor(["remote"])).toEqual(["india_unspecified", "remote"]);
  });

  it("opens all of India and remote for Anywhere", () => {
    const keys = locationsFor(["anywhere"]);
    expect(keys).toEqual(
      expect.arrayContaining(["Chennai", "Kolkata", "other_india", "remote"]),
    );
    expect(keys).not.toContain("unknown");
  });

  it("puts a city with no bucket of its own under Other India", () => {
    expect(locationsFor(["Ahmedabad"])).toContain("other_india");
  });

  it("uses the big hubs until the student has answered", () => {
    expect(locationsFor([])).toBe(DEFAULT_LOCATIONS);
    expect(locationsFor(undefined)).toBe(DEFAULT_LOCATIONS);
  });
});

describe("the company filter", () => {
  const fetchMock = vi.fn(async (url: string) => {
    const search = new URL(url, "http://x").searchParams.get("search");
    const name = search ? "Zoho" : "Acme";
    return Response.json({ data: [{ id: name, name }], meta: {} });
  });
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(() => vi.unstubAllGlobals());

  it("finds a company the first page of names does not reach", async () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CompanyFilter companyId="" onChange={onChange} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Company" }));
    await screen.findByText("Acme");
    await userEvent.type(
      screen.getByPlaceholderText("Search companies"),
      "zoh",
    );
    await userEvent.click(await screen.findByText("Zoho"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("Zoho"));
  });
});
