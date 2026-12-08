import { LLMOutputError } from "./llmJson.js";

// An error whose message is safe to show the user, with its own status code.
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

// One place that turns an error into a response:
//   AppError        -> its own status and message (e.g. 400 "Could not read this PDF")
//   LLMOutputError  -> 502 (the AI returned unusable output twice)
//   CastError       -> 400 (an id in the URL is not a valid MongoDB id)
//   anything else   -> logged on the server, generic 500 for the user (no internal details)
export const sendError = (res, error, context = "Request") => {
  if (error instanceof AppError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error instanceof LLMOutputError) {
    return res.status(502).json({
      success: false,
      message: "The AI returned an invalid response. Please try again.",
    });
  }
  if (error?.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid id" });
  }
  console.error(`${context} error:`, error);
  return res.status(500).json({
    success: false,
    message: "Something went wrong. Please try again.",
  });
};
