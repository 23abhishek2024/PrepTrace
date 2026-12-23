import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import authRoutes from "./routes/auth.routes.js";
import resumeRoutes from "./routes/resume.routes.js";
import interviewRoutes from "./routes/interview.routes.js";
import roadmapRoutes from "./routes/roadmap.routes.js";
import { getMe } from "./controllers/auth.controller.js";
import { isAuth } from "./middleware/isAuth.js";
import { apiLimiter } from "./middleware/rateLimit.js";

// The Express app, without listening or connecting to MongoDB, so tests can
// start it on a random port. server.js does the listening.
const app = express();

// Behind a proxy (Render, Nginx) the client IP is in X-Forwarded-For;
// rate limiting needs the real IP. TRUST_PROXY=1 means "one proxy in front".
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

// Middlewares (order matters)
app.use(helmet()); // security headers: nosniff, frame-ancestors, HSTS, ...
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true, // allow the login cookie
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));
app.use(cookieParser());

// Base Route
app.get("/", (req, res) => {
  res.json({ message: "PrepTrace Monolith Server is running!" });
});

// Health check for the host / load balancer: is the process up, is MongoDB connected?
app.get("/api/health", (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(dbConnected ? 200 : 503).json({ status: dbConnected ? "ok" : "degraded", db: dbConnected });
});

// Routes
app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/resume", resumeRoutes);
app.use("/api/interview", interviewRoutes);
app.use("/api/roadmap", roadmapRoutes);
app.get("/api/me", isAuth, getMe);

// Unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Last resort: errors passed to next(err), e.g. invalid JSON in the body
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Invalid JSON in request body" });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request body is too large" });
  }
  console.error("Unhandled error:", err);
  return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
});

export default app;
