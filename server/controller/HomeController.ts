import express from "express";
import service from "../service/HomeService";
import liveTracking from "../service/LivetrackingService";
import { getCache, setCache } from "./CacheManager";

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    let homeData = getCache<Awaited<ReturnType<typeof service.get>>>(req);
    if (!homeData) {
      homeData = await service.get();
      setCache(req, homeData);
    }

    // Only the public part of the homepage belongs in the shared cache.
    if (req.authStatus === "VALID") {
      res.set("Cache-Control", "private, no-store");
      return res.json({
        ...homeData,
        liveFlights: liveTracking.getActiveDistances(),
      });
    }
    res.json(homeData);
  } catch (error) {
    next(error);
  }
});

export default router;
module.exports = router;
