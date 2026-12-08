import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

const unauthorized = (res, message) => res.status(401).json({ success: false, message });

// Protected routes: who is calling?
// 1. Token from the httpOnly cookie (browser) or "Authorization: Bearer" (API tools)
// 2. Verify signature and expiry with JWT_SECRET
// 3. Load the user from MongoDB (a deleted user's token stops working)
// 4. The token's version must match the user's tokenVersion ("log out everywhere")
export const isAuth = async (req, res, next) => {
  const header = req.headers?.authorization || "";
  const token = req.cookies?.token || (header.startsWith("Bearer ") ? header.slice(7) : null);

  if (!token) return unauthorized(res, "Unauthorized: Please log in");

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return unauthorized(res, "Invalid or expired token, please log in again");
  }
  if (!decoded?.id) return unauthorized(res, "Invalid or expired token, please log in again");

  try {
    const user = await User.findById(decoded.id).select("-password");
    if (!user) return unauthorized(res, "User does not exist");

    // Tokens issued before "log out everywhere" carry an older version
    if ((decoded.v || 0) !== (user.tokenVersion || 0)) {
      return unauthorized(res, "Session ended, please log in again");
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Auth error:", error);
    return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
};
