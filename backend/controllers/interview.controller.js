import Interview from "../models/interview.model.js";
import { interviewAgent } from "../agents/interview.agent.js";
import { feedbackAgent } from "../agents/feedback.agent.js";
import { summaryAgent } from "../agents/summary.agent.js";
import Resume from "../models/resume.model.js";
import { sendError } from "../utils/http.js";
import { cleanShortField } from "../utils/promptGuard.js";
import { buildInterviewStats, computeOverallScore } from "../utils/interviewScore.js";

// A claim older than this is treated as abandoned (e.g. the server restarted mid-request)
const CLAIM_TIMEOUT_MS = 2 * 60 * 1000;

// Atomically "claim" an in-progress interview for this request. MongoDB applies the
// filter and the update as one operation on one document, so if two requests arrive
// together (double click, two tabs, the timer firing as the user clicks Submit)
// only one gets the interview back; the other gets null.
export const claimInterview = (interviewId, userId) =>
  Interview.findOneAndUpdate(
    {
      _id: interviewId,
      userId, // ownership check: you can only touch your own interview
      status: "in-progress",
      $or: [
        { processingSince: null },
        { processingSince: { $lt: new Date(Date.now() - CLAIM_TIMEOUT_MS) } },
      ],
    },
    { $set: { processingSince: new Date() } },
    { new: true }
  );

const releaseClaim = (interviewId) =>
  Interview.updateOne({ _id: interviewId }, { $set: { processingSince: null } }).catch((error) =>
    console.error("Could not release interview claim:", error)
  );

// Why the claim failed: not yours / not found, already finished, or busy
const explainFailedClaim = async (res, interviewId, userId) => {
  const existing = await Interview.findOne({ _id: interviewId, userId });
  if (!existing) {
    return res.status(404).json({ success: false, message: "Interview not found" });
  }
  if (existing.status === "completed") return { completed: existing };
  return res.status(409).json({
    success: false,
    message: "Your previous answer is still being scored. Please wait a moment.",
  });
};

// The LLM writes the report text; the overall score is computed in code
const finishInterview = async (interview, { endedEarly = false } = {}) => {
  const report = await summaryAgent({
    role: interview.role,
    type: interview.type,
    questions: interview.questions,
  });
  interview.status = "completed";
  interview.endedEarly = endedEarly;
  interview.overallScore = computeOverallScore(interview.questions);
  interview.summary = report.summary || "";
  interview.strengths = report.strengths || [];
  interview.weaknesses = report.weaknesses || [];
  interview.recommendations = report.recommendations || [];
};

export const startInterview = async (req, res) => {
  try {
    const userId = req.user._id;
    // `resume` in the request body is ignored on purpose: the resume is loaded
    // from the database so a client cannot inject a fake resume into the prompt.
    const { type, useResume = false } = req.body;
    const role = cleanShortField(req.body.role, 100);
    const interviewType = String(type || "").toLowerCase();
    const withResume = useResume === true || useResume === "true";

    if (!interviewType || !role) {
      return res.status(400).json({
        success: false,
        message: "Interview type and role are required",
      });
    }

    if (!["technical", "hr"].includes(interviewType)) {
      return res.status(400).json({
        success: false,
        message: "Interview type must be technical or hr",
      });
    }

    let resume = null;
    if (withResume) {
      resume = await Resume.findOne({ userId }).lean();
      if (!resume) {
        return res.status(400).json({
          success: false,
          message: "Please upload your resume first",
        });
      }
    }

    // Questions are generated with references retrieved from the question bank (RAG)
    const { questions } = await interviewAgent({ role, type: interviewType, resume });

    const interview = await Interview.create({
      userId,
      type: interviewType,
      role,
      useResume: withResume,
      questions,
      currentQuestion: 0,
      status: "in-progress",
    });

    // Only the first question is sent; each answer's response brings the next one
    return res.status(200).json({
      success: true,
      interviewId: interview._id,
      currentQuestion: 0,
      totalQuestions: interview.questions.length,
      question: interview.questions[0],
    });
  } catch (error) {
    return sendError(res, error, "Start interview");
  }
};

export const submitAnswer = async (req, res) => {
  const userId = req.user._id;
  // String() so an object like {"$ne": null} can't be used as a query operator
  const interviewId = req.body.interviewId ? String(req.body.interviewId) : "";
  const { answer } = req.body;

  if (!interviewId || answer === undefined) {
    return res.status(400).json({
      success: false,
      message: "Interview Id and Answer are required",
    });
  }

  let interview = null;
  try {
    interview = await claimInterview(interviewId, userId);
    if (!interview) {
      const result = await explainFailedClaim(res, interviewId, userId);
      if (result?.completed) {
        return res.status(400).json({ success: false, message: "Interview already completed" });
      }
      return result;
    }

    // The server, not the client, decides which question is being answered
    const index = interview.currentQuestion;
    const currentQuestion = interview.questions[index];
    if (!currentQuestion) {
      await releaseClaim(interview._id);
      return res.status(400).json({ success: false, message: "Invalid question index" });
    }

    const answerText = String(answer ?? "");
    currentQuestion.userAnswer = answerText;
    currentQuestion.feedback = await feedbackAgent({
      question: currentQuestion.question,
      answer: answerText, // empty (skipped) answers score 0 without an AI call
      difficulty: currentQuestion.difficulty,
    });
    interview.currentQuestion = index + 1;

    const completed = interview.currentQuestion >= interview.questions.length;
    if (completed) await finishInterview(interview);

    interview.processingSince = null; // release the claim in the same save
    await interview.save();

    if (completed) {
      return res.status(200).json({
        success: true,
        completed: true,
        interview,
        feedback: currentQuestion.feedback,
      });
    }
    return res.status(200).json({
      success: true,
      completed: false,
      currentQuestion: interview.currentQuestion,
      question: interview.questions[interview.currentQuestion],
      feedback: currentQuestion.feedback,
    });
  } catch (error) {
    if (interview) await releaseClaim(interview._id); // let the user try again
    return sendError(res, error, "Submit answer");
  }
};

// End an interview early.
// 1. If the candidate typed an answer for the current question, it is evaluated first.
// 2. Only the answered questions are kept, so the report, the overall score and the
//    dashboard averages are not dragged down by questions that were never asked.
// 3. If nothing was answered, the interview is discarded (there is nothing to report).
export const endInterview = async (req, res) => {
  const userId = req.user._id;
  const interviewId = req.body.interviewId ? String(req.body.interviewId) : "";
  const { answer = "" } = req.body;

  if (!interviewId) {
    return res.status(400).json({
      success: false,
      message: "Interview Id is required",
    });
  }

  let interview = null;
  try {
    interview = await claimInterview(interviewId, userId);
    if (!interview) {
      const result = await explainFailedClaim(res, interviewId, userId);
      // Already finished (e.g. double click): just return it
      if (result?.completed) {
        return res.status(200).json({ success: true, completed: true, interview: result.completed });
      }
      return result;
    }

    const current = interview.questions[interview.currentQuestion];
    const answerText = String(answer || "").trim();
    if (current && answerText) {
      current.userAnswer = answerText;
      current.feedback = await feedbackAgent({
        question: current.question,
        answer: answerText,
        difficulty: current.difficulty,
      });
      interview.currentQuestion++;
    }

    const answeredCount = interview.currentQuestion;

    if (answeredCount === 0) {
      await Interview.deleteOne({ _id: interview._id });
      return res.status(200).json({
        success: true,
        completed: false,
        discarded: true,
        message: "Interview ended before any answer, so it was discarded.",
      });
    }

    interview.questions = interview.questions.slice(0, answeredCount);
    await finishInterview(interview, { endedEarly: true });
    interview.processingSince = null;
    await interview.save();

    return res.status(200).json({
      success: true,
      completed: true,
      endedEarly: true,
      interview,
    });
  } catch (error) {
    if (interview) await releaseClaim(interview._id);
    return sendError(res, error, "End interview");
  }
};

export const getInterview = async (req, res) => {
  try {
    const interview = await Interview.findOne({ _id: req.params.id, userId: req.user._id });

    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found",
      });
    }

    return res.status(200).json({
      success: true,
      interview,
    });
  } catch (error) {
    return sendError(res, error, "Get interview");
  }
};

export const getAllInterviews = async (req, res) => {
  try {
    const userId = req.user._id;

    // Stats need only these fields; .lean() returns plain objects (faster than documents)
    const forStats = await Interview.find({ userId })
      .select("type status overallScore questions.feedback")
      .lean();

    // History list: newest 20, summary fields only (not every answer and feedback)
    const interviews = await Interview.find({ userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .select("role type status overallScore endedEarly createdAt")
      .lean();

    return res.status(200).json({
      success: true,
      interviews,
      ...buildInterviewStats(forStats),
    });
  } catch (error) {
    return sendError(res, error, "Get all interviews");
  }
};
