import { Router, type IRouter } from "express";
import healthRouter from "./health";
import publicStatsRouter from "./public-stats";
import profileRouter from "./profile";
import settingsRouter from "./settings";
import accountRouter from "./account";
import dashboardRouter from "./dashboard";
import companiesRouter from "./companies";
import jobsRouter from "./jobs";
import applicationsRouter from "./applications";
import bookmarksRouter from "./bookmarks";
import savedSearchesRouter from "./savedSearches";
import notificationsRouter from "./notifications";
import providersRouter from "./providers";
import syncRouter from "./sync";
import catalogRouter from "./catalog";
import sourcesRouter from "./sources";
import aiRouter from "./ai";
import adminRouter from "./admin";
import demoRouter from "../demo/demo";

const router: IRouter = Router();

router.get("/", (_req, res) => {
  res.json({ ok: true, status: "running" });
});

router.use(healthRouter);
router.use(publicStatsRouter);
router.use(profileRouter);
router.use(settingsRouter);
router.use(accountRouter);
router.use(dashboardRouter);
router.use(companiesRouter);
router.use(jobsRouter);
router.use(applicationsRouter);
router.use(bookmarksRouter);
router.use(savedSearchesRouter);
router.use(notificationsRouter);
router.use(providersRouter);
router.use(syncRouter);
router.use(catalogRouter);
router.use(sourcesRouter);
router.use(aiRouter);
router.use(adminRouter);
router.use(demoRouter);

export default router;
