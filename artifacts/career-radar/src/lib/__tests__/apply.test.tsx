import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getGetApplicationStatusMapQueryKey } from "@workspace/api-client-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { useApply } from "../apply";

const fetchMock = vi.fn();
const open = vi.fn();
/** Each write as "METHOD path body". */
const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== "GET")
    .map(([url, init]) => [
      `${init.method} ${url}`,
      init.body ? (JSON.parse(init.body) as Record<string, unknown>) : null,
    ]);

function Card() {
  const { apply } = useApply();
  return (
    <button onClick={() => apply("job-1", "https://x.test")}>Apply</button>
  );
}

async function applyWith(statuses: Record<string, string>) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(getGetApplicationStatusMapQueryKey(), statuses);
  render(
    <QueryClientProvider client={client}>
      <Card />
      <Toaster />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Apply" }));
}

beforeEach(() => {
  // Not in jsdom, and sonner calls it on every press.
  Element.prototype.setPointerCapture = () => {};
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("open", open);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  open.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url, init) =>
    init?.method === "DELETE"
      ? new Response(null, { status: 204 })
      : Response.json({ id: "app-1", jobId: "job-1" }),
  );
});
afterEach(() => {
  toast.dismiss();
  vi.unstubAllGlobals();
});

it("opens the posting, logs it, and Undo removes the log", async () => {
  await applyWith({});
  expect(open).toHaveBeenCalledOnce();
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await waitFor(() => expect(writes()).toHaveLength(2));
  expect(writes()).toMatchObject([
    ["POST /api/applications", { jobId: "job-1", status: "applied" }],
    ["DELETE /api/applications/app-1", null],
  ]);
});

it("puts a job that was saved back to Saved, never deleting its notes", async () => {
  await applyWith({ "job-1": "saved" });
  await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await waitFor(() => expect(writes()).toHaveLength(2));
  expect(writes()[1]).toEqual([
    "PUT /api/applications/app-1",
    { status: "saved", appliedDate: null },
  ]);
});

it("only opens the posting when the job is already applied to", async () => {
  await applyWith({ "job-1": "interview_pending" });
  expect(open).toHaveBeenCalledOnce();
  expect(writes()).toEqual([]);
});
