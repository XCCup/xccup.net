import express from "express";
import liveTracking from "../service/LivetrackingService";
import { requesterMustBeLoggedIn } from "./Auth";

const router = express.Router();

router.get("/", requesterMustBeLoggedIn, (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.json(liveTracking.getActive());
});

export default router;
