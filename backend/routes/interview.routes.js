import express from "express";
import {
  startInterview,
  submitAnswer,
  endInterview,
  getAllInterviews,
  getInterview,
} from "../controllers/interview.controller.js";
import { isAuth } from "../middleware/isAuth.js";
import { aiLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

router.post("/start", isAuth, aiLimiter, startInterview);
router.post("/answer", isAuth, aiLimiter, submitAnswer);
router.post("/end", isAuth, aiLimiter, endInterview); // end early: report for answered questions only
router.get("/all", isAuth, getAllInterviews);
router.get("/:id", isAuth, getInterview);

export default router;
