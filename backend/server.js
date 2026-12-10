import dotenv from "dotenv";
dotenv.config();

import { connectDB } from "./config/db.js";

// Imported after dotenv so the app reads the right environment
const { default: app } = await import("./app.js");

const PORT = process.env.PORT || 8000;

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is not set. Refusing to start without it.");
  process.exit(1);
}

// Connect to MongoDB first, then accept requests
await connectDB();
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
