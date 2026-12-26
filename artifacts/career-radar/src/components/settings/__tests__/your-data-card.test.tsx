import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const signOut = vi.hoisted(() => vi.fn());
vi.mock("@clerk/react", () => ({ useClerk: () => ({ signOut }) }));

import { YourDataCard } from "../your-data-card";

const fetchMock = vi.fn();
const calls = () =>
  fetchMock.mock.calls.map(
    ([url, init]) => `${init?.method ?? "GET"} ${String(url)}`,
  );

beforeEach(() => {
  signOut.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <YourDataCard />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openAndConfirm() {
  await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
  const confirm = screen.getByRole("button", { name: "Delete everything" });
  expect(confirm).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/to confirm/), "Delete");
  await userEvent.click(confirm);
}

it("deletes only after the word is typed, then signs the student out", async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  await openAndConfirm();
  await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
  expect(calls()).toEqual(["DELETE /api/account"]);
  // Until the page is left, a second press must not start again.
  expect(screen.getByRole("button", { name: "Deleting…" })).toBeDisabled();
});

it("keeps the student signed in when the deletion did not finish", async () => {
  fetchMock.mockResolvedValue(Response.json({ error: "no" }, { status: 500 }));
  await openAndConfirm();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Delete everything" }),
    ).toBeEnabled(),
  );
  expect(signOut).not.toHaveBeenCalled();
});

it("saves the export as a dated JSON file", async () => {
  const createObjectURL = vi.fn((_file: Blob) => "blob:export");
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }),
  );
  let saved = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved = this.download;
  });
  fetchMock.mockResolvedValue(Response.json({ profile: { name: "Asha" } }));
  await userEvent.click(screen.getByRole("button", { name: "Download" }));
  await waitFor(() =>
    expect(saved).toMatch(/^careerradar-\d{4}(-\d\d){2}\.json$/),
  );
  expect(calls()).toEqual(["GET /api/account/export"]);
  expect(createObjectURL.mock.calls[0]?.[0].size).toBeGreaterThan(20);
});
