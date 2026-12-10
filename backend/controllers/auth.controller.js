import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import { sendError } from "../utils/http.js";

const TOKEN_DAYS = 7;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Cookie settings in one place, used when setting AND clearing the cookie.
// COOKIE_SAMESITE=none is needed when the frontend and the API are on different
// sites; browsers only accept SameSite=None together with Secure (HTTPS).
export const cookieOptions = () => {
  const sameSite = (process.env.COOKIE_SAMESITE || "lax").toLowerCase();
  return {
    httpOnly: true, // JavaScript can't read it, so an XSS bug can't steal it
    secure: sameSite === "none" || process.env.NODE_ENV === "production",
    sameSite,
  };
};

// The token carries the user's tokenVersion; "log out everywhere" bumps it,
// which makes every older token invalid (see middleware/isAuth.js).
const generateTokenAndSetCookie = (res, user) => {
  const token = jwt.sign({ id: user._id, v: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: `${TOKEN_DAYS}d`,
  });
  res.cookie("token", token, { ...cookieOptions(), maxAge: TOKEN_DAYS * 24 * 60 * 60 * 1000 });
  return token;
};

// Compared against when the email doesn't exist, so a wrong email takes as
// long as a wrong password (no timing hint about which emails are registered)
const DUMMY_HASH = bcrypt.hashSync("placeholder-password-never-used", 10);

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

const publicUser = (user) => {
  const userObj = user.toObject();
  delete userObj.password;
  delete userObj.tokenVersion;
  return userObj;
};

export const register = async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields: name, email, password",
      });
    }

    if (!EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ success: false, message: "Please enter a valid email address" });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    // bcrypt only uses the first 72 bytes; longer passwords would be silently cut
    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ success: false, message: "Password must be at most 72 bytes long" });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "User already exists with this email",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10); // 10 salt rounds

    const user = await User.create({ name, email, password: hashedPassword });

    generateTokenAndSetCookie(res, user);

    return res.status(201).json({
      success: true,
      message: "Registered successfully",
      user: publicUser(user),
    });
  } catch (error) {
    // Two sign-ups with the same email at the same moment: the unique index wins
    if (error?.code === 11000) {
      return res.status(400).json({ success: false, message: "User already exists with this email" });
    }
    return sendError(res, error, "Register");
  }
};

export const login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide both email and password",
      });
    }

    const user = await User.findOne({ email });
    // Same message for "no such user" and "wrong password", so nobody can
    // find out which emails are registered
    const isMatch = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
    if (!user || !isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    generateTokenAndSetCookie(res, user);

    return res.status(200).json({
      success: true,
      message: "Logged in successfully",
      user: publicUser(user),
    });
  } catch (error) {
    return sendError(res, error, "Login");
  }
};

export const logout = async (req, res) => {
  res.clearCookie("token", cookieOptions());
  return res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};

// Log out on every device: tokens issued before this moment stop working
export const logoutAll = async (req, res) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    res.clearCookie("token", cookieOptions());
    return res.status(200).json({
      success: true,
      message: "Logged out on all devices",
    });
  } catch (error) {
    return sendError(res, error, "Logout all");
  }
};

export const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    user: publicUser(req.user),
  });
};
