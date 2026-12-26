import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import express, { type Router } from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";

vi.mock("@clerk/express", () => ({
  getAuth: vi.fn(),
  createClerkClient: () => ({}),
}));

// A route that stops refusing must fail its test, not start a real sync.
vi.mock("../providers/scheduler", () => ({ schedulerService: {} }));
vi.mock("../providers/verify", () => ({}));

// No route below may get as far as a query: every request is refused.
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  return { ...schema, db: {}, pool: {} };
});

import { getAuth } from "@clerk/express";
import router from "../routes";
import { requireOwner } from "./requireOwner";

const OWNER = "user_owner";
const signedInAs = (userId: string | null) =>
  vi
    .mocked(getAuth)
    .mockReturnValue({ userId } as unknown as ReturnType<typeof getAuth>);

/** What a signed-in student may write: their own rows, and nothing shared. */
const STUDENT_WRITES = [
  "PUT /profile",
  "PUT /settings",
  "DELETE /account",
  "POST /applications",
  "PUT /applications/:id",
  "DELETE /applications/:id",
  "POST /bookmarks",
  "DELETE /bookmarks/:jobId",
  "POST /saved-searches",
  "DELETE /saved-searches/:id",
  "DELETE /notifications",
  "POST /notifications/read-all",
  "POST /notifications/:id/read",
  "POST /jobs/:id/dismiss",
  "DELETE /jobs/:id/dismiss",
  "POST /jobs/capture",
  "POST /jobs/capture/confirm",
];
/** No session at all: the cron secret, or the demo's own limiter. */
const OTHER_GATES = [
  "POST /sync/cron",
  "POST /ai/batch-score",
  "POST /demo/session",
];

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
}

function routesOf(r: Router): string[] {
  return (r as unknown as { stack: Layer[] }).stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods).map(
          (m) => `${m.toUpperCase()} ${layer.route!.path}`,
        )
      : layer.handle.stack
        ? routesOf(layer.handle as unknown as Router)
        : [],
  );
}

const writes = routesOf(router).filter((r) => !r.startsWith("GET "));
// GET /sync/verify requests every employer's site, so it is not a plain read.
const ownerRoutes = [
  ...writes.filter((r) => ![...STUDENT_WRITES, ...OTHER_GATES].includes(r)),
  "GET /sync/verify",
];

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", router);
  app.post("/probe", requireOwner, (_req, res) => {
    res.json({ ok: true });
  });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  vi.stubEnv("OWNER_CLERK_USER_ID", OWNER);
});

async function status(route: string): Promise<number> {
  const [method, path] = route.split(" ") as [string, string];
  const res = await fetch(`${baseUrl}/api${path.replace(/:\w+/g, "x")}`, {
    method,
  });
  return res.status;
}

describe("routes that change what every user shares", () => {
  it("covers the job and company tables, the sync and the admin routes", () => {
    expect(ownerRoutes).toEqual(
      expect.arrayContaining([
        "POST /jobs",
        "PUT /jobs/:id",
        "DELETE /jobs/:id",
        "POST /companies",
        "POST /providers/run",
        "POST /sync/all",
        "POST /admin/backfill-relevance",
      ]),
    );
  });

  // Derived from the router, so a new write route fails here until it is
  // either owner-only or listed above as a student's own.
  it.each(ownerRoutes)("%s refuses a student", async (route) => {
    signedInAs("user_student");
    expect(await status(route)).toBe(403);
  });

  it.each(ownerRoutes)("%s refuses a visitor", async (route) => {
    signedInAs(null);
    expect(await status(route)).toBe(401);
  });
});

describe("requireOwner", () => {
  const probe = () => fetch(`${baseUrl}/probe`, { method: "POST" });

  it("lets the owner through", async () => {
    signedInAs(OWNER);
    expect((await probe()).status).toBe(200);
  });

  it.each(["", "  ", "owner@example.test"])(
    "lets nobody through when OWNER_CLERK_USER_ID is %j",
    async (value) => {
      vi.stubEnv("OWNER_CLERK_USER_ID", value);
      signedInAs(OWNER);
      expect((await probe()).status).toBe(403);
    },
  );
});
