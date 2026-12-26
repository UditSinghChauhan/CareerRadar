import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";
import {
  requireAuth,
  type AuthenticatedRequest,
} from "../middlewares/requireAuth";
import { UpdateSettingsBody } from "@workspace/api-zod";
import { isTimeZone } from "../lib/time-zone";

const router = Router();

async function getOrCreateSettings(clerkUserId: string) {
  const [existing] = await db
    .select()
    .from(settingsTable)
    .where(eq(settingsTable.clerkId, clerkUserId));

  if (existing) return existing;

  const [created] = await db
    .insert(settingsTable)
    .values({ clerkId: clerkUserId })
    .returning();

  return created;
}

router.get("/settings", requireAuth, async (req, res) => {
  const { clerkUserId } = req as AuthenticatedRequest;
  try {
    const settings = await getOrCreateSettings(clerkUserId);
    res.json(settings);
  } catch (err) {
    req.log.error({ err }, "Failed to get settings");
    res.status(500).json({ error: "Failed to get settings" });
  }
});

router.put("/settings", requireAuth, async (req, res) => {
  const { clerkUserId } = req as AuthenticatedRequest;
  const parsed = UpdateSettingsBody.safeParse(req.body);

  if (!parsed.success) {
    res
      .status(400)
      .json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }
  const { timezone } = parsed.data;
  if (timezone !== undefined && !isTimeZone(timezone)) {
    res.status(400).json({ error: `"${timezone}" is not a time zone name` });
    return;
  }

  try {
    await getOrCreateSettings(clerkUserId);

    const [updated] = await db
      .update(settingsTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(settingsTable.clerkId, clerkUserId))
      .returning();

    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Failed to update settings");
    res.status(500).json({ error: "Failed to update settings" });
  }
});

export default router;
