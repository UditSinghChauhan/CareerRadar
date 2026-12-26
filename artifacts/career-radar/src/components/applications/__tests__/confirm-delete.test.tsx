import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApplicationsPage } from "@/pages/applications";

it("deletes from the drawer only after the student confirms", async () => {
  const application = {
    id: "app-1",
    jobId: "job-1",
    status: "applied",
    referralStatus: "none",
    job: { id: "job-1", title: "SDE Intern", company: { name: "Acme" } },
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
    init?.method === "DELETE"
      ? new Response(null, { status: 204 })
      : Response.json(
          url.includes("/api/applications?")
            ? { data: [application], meta: { total: 1 } }
            : {},
        ),
  );
  vi.stubGlobal("fetch", fetchMock);
  const deletes = () =>
    fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE");

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApplicationsPage />
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByText("SDE Intern"));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("Delete this application?");
  expect(deletes()).toHaveLength(0);

  await userEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(deletes()).toHaveLength(1);
  expect(deletes()[0]![0]).toContain("/api/applications/app-1");
  vi.unstubAllGlobals();
});
