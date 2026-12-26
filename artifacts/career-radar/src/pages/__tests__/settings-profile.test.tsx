import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  getGetProfileQueryKey,
  getGetSettingsQueryKey,
} from "@workspace/api-client-react";

// Clerk's hooks need a provider; the page only signs out with them.
vi.mock("@clerk/react", () => ({ useClerk: () => ({ signOut: vi.fn() }) }));

import { ProfilePage } from "../profile";
import { SettingsPage } from "../settings";

const profile = {
  id: "p1",
  name: "New Student",
  graduationYear: 2027,
  cgpa: 7.5,
  skills: ["React"],
  preferredLocations: [],
};
const settings = { dailyApplicationTarget: 10, timezone: "Asia/Kolkata" };

const fetchMock = vi.fn();

function show(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(getGetProfileQueryKey(), profile);
  client.setQueryData(getGetSettingsQueryKey(), settings);
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const answer = (status: number, body: unknown) =>
  fetchMock.mockImplementation(async () => Response.json(body, { status }));
const sent = () => {
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
  return JSON.parse(put![1].body as string) as Record<string, unknown>;
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Profile", () => {
  it("clears a graduation year and CGPA the student emptied", async () => {
    answer(200, profile);
    show(<ProfilePage />);
    await userEvent.clear(await screen.findByLabelText("Graduation year"));
    await userEvent.clear(screen.getByLabelText("CGPA (out of 10)"));
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sent()).toMatchObject({ graduationYear: null, cgpa: null });
  });
});

describe("Settings", () => {
  it("offers no control for email, which is never sent", async () => {
    show(<SettingsPage />);
    expect(
      await screen.findByText("Reminders and job alerts"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Alert days")).toBeNull();
  });

  it("says which field is wrong when the server refuses the time zone", async () => {
    answer(400, { error: "not a zone" });
    show(<SettingsPage />);
    const field = await screen.findByLabelText("Time zone");
    await userEvent.clear(field);
    await userEvent.type(field, "India");
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[0]!);

    expect(
      await screen.findByText(/Try a name like Asia\/Kolkata/),
    ).toBeInTheDocument();
  });
});
