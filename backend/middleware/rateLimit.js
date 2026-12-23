import rateLimit from "express-rate-limit";

const tooMany = (message) => ({ success: false, message });

// Login and sign-up: stops password guessing. Counted per IP address.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: tooMany("Too many login attempts. Please try again in 15 minutes."),
});

// AI routes (resume analysis, interview, roadmap): every call costs LLM tokens.
// Counted per logged-in user, so must run after isAuth.
export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.AI_RATE_LIMIT) || 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user._id}`,
  message: tooMany("You have used the AI a lot in the last hour. Please try again a little later."),
});

// Everything under /api: a loose safety net against floods. Counted per IP.
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT) || 500,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: tooMany("Too many requests. Please slow down."),
});
