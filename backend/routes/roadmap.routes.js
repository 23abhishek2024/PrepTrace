import express from "express";
import {
  generateRoadmap,
  getAllRoadmap,
  getRoadmapbyId,
} from "../controllers/roadmap.controller.js";
import { isAuth } from "../middleware/isAuth.js";
import { aiLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

router.post("/generate", isAuth, aiLimiter, generateRoadmap);
router.get("/all", isAuth, getAllRoadmap);
router.get("/:id", isAuth, getRoadmapbyId);

export default router;
