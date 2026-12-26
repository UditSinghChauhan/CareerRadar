import { type Request, type Response, type NextFunction } from "express";
import { requireAuth, type AuthenticatedRequest } from "./requireAuth";

/** The Clerk user id of the person who runs this deployment, or null. */
function ownerUserId(): string | null {
  const id = process.env["OWNER_CLERK_USER_ID"]?.trim();
  return id && id.startsWith("user_") ? id : null;
}

/**
 * For the routes that maintain what every user shares: the job and company
 * tables, the provider sync and the backfills. Students' own routes keep
 * `requireAuth`.
 *
 * With OWNER_CLERK_USER_ID unset nobody passes. The scheduled sync and the
 * nightly batch are unaffected: they use the cron secret (lib/cron-auth.ts).
 */
export function requireOwner(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, () => {
    if ((req as AuthenticatedRequest).clerkUserId !== ownerUserId()) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  });
}
