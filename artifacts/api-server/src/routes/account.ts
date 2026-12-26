import { Router } from "express";
import { createClerkClient } from "@clerk/express";
import {
  requireAuth,
  type AuthenticatedRequest,
} from "../middlewares/requireAuth";
import {
  deleteAccountRows,
  exportAccount,
} from "../account/account.repository";

const clerkClient = createClerkClient({
  secretKey: process.env.CLERK_SECRET_KEY,
});

const router = Router();

router.get("/account/export", requireAuth, async (req, res) => {
  const { clerkUserId } = req as AuthenticatedRequest;
  try {
    const data = await exportAccount(clerkUserId);
    res.setHeader("Cache-Control", "no-store");
    res.json(data);
  } catch (err) {
    req.log.error({ err }, "Failed to export account");
    res.status(500).json({ error: "Failed to export account" });
  }
});

/**
 * The rows go first. If Clerk then fails, the student can still sign in and
 * try again; the other way round, their data would outlive the only account
 * that could ask for it to be deleted.
 */
router.delete("/account", requireAuth, async (req, res) => {
  const { clerkUserId } = req as AuthenticatedRequest;
  try {
    await deleteAccountRows(clerkUserId);
    await clerkClient.users.deleteUser(clerkUserId).catch((err) => {
      // Already gone: an earlier attempt finished and its answer was lost.
      if ((err as { status?: number }).status !== 404) throw err;
    });
    res.status(204).end();
  } catch (err) {
    req.log.error({ err }, "Failed to delete account");
    res.status(500).json({ error: "Failed to delete account" });
  }
});

export default router;
