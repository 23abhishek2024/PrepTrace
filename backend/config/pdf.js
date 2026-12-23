import { PDFParse } from "pdf-parse";
import { AppError } from "../utils/http.js";

// Extract plain text from a PDF held in memory (multer memoryStorage).
const extractText = async (buffer) => {
  try {
    const pdf = new PDFParse({ data: buffer });
    const result = await pdf.getText();
    await pdf.destroy?.();
    return result.text || "";
  } catch (error) {
    console.error("PDF Parsing Error:", error);
    // A broken or password-protected PDF is the user's file, not a server bug
    throw new AppError(400, "Could not read this PDF. Please upload a valid, text-based PDF.");
  }
};

export default extractText;
