import express from "express";
import { register, login, logout, logoutAll } from "../controllers/auth.controller.js";
import { isAuth } from "../middleware/isAuth.js";
import { authLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.get("/logout", logout);
router.post("/logout-all", isAuth, logoutAll);

export default router;
