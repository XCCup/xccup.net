import cron from "node-cron";
import config from "../config/env-config";
import logger from "../config/logger";
import liveTracking from "../service/LivetrackingService";

if (config.get("liveTrackingEnabled")) {
  if (!config.get("flarmApiKey").trim()) {
    logger.error("LT: Tracking disabled because FLARM_API_KEY is missing");
  } else {
    cron.schedule("* 8-21 * * *", liveTracking.refresh, {
      noOverlap: true,
      timezone: config.get("timezone"),
    });
  }
}
