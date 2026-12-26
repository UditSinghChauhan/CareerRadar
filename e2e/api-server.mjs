/**
 * Starts the API server for the suite, with the test user as the deployment's
 * owner: some specs prepare their rows through the owner's routes
 * (api-server/src/middlewares/requireOwner.ts). Its id is only known once
 * Clerk has been asked, which is why this is not an `env` entry in
 * playwright.config.ts.
 */
import { spawn } from "node:child_process";
import { ensureTestUser } from "./test-user.mjs";

const child = spawn("pnpm --filter @workspace/api-server run dev", {
  shell: true,
  stdio: "inherit",
  env: { ...process.env, OWNER_CLERK_USER_ID: await ensureTestUser() },
});
child.on("exit", (code) => process.exit(code ?? 1));
