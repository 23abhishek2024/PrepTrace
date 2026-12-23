// Interview numbers computed in code, not by the LLM (same idea as the ATS score):
// the LLM scores each answer, code combines the scores, so the result is
// stable, explainable and testable.

const CRITERIA = [
  ["correctness", "Correctness"],
  ["clarity", "Clarity"],
  ["relevance", "Relevance"],
  ["detail", "Detail"],
  ["efficiency", "Efficiency"],
  ["communication", "Communication"],
  ["problemSolving", "Problem solving"],
  ["creativity", "Creativity"],
];

const scoreOf = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Overall interview score (0-100) = average of the answer scores, rounded. */
export const computeOverallScore = (questions = []) => {
  if (!questions.length) return 0;
  const total = questions.reduce((sum, q) => sum + scoreOf(q.feedback?.score), 0);
  return Math.round(total / questions.length);
};

/** Average of each of the 8 criteria over every question of these interviews. */
export const averageCriteria = (interviews = []) => {
  const totals = Object.fromEntries(CRITERIA.map(([key]) => [key, 0]));
  let count = 0;
  for (const interview of interviews) {
    for (const q of interview.questions || []) {
      for (const [key] of CRITERIA) totals[key] += scoreOf(q.feedback?.[key]);
      count++;
    }
  }
  return CRITERIA.map(([key, skill]) => ({ skill, score: count ? Math.round(totals[key] / count) : 0 }));
};

/** Dashboard numbers for one user's interviews. */
export const buildInterviewStats = (interviews = []) => {
  const completed = interviews.filter((item) => item.status === "completed");
  const technical = completed.filter((item) => item.type === "technical");
  const hr = completed.filter((item) => item.type === "hr");
  const averageScore = completed.length
    ? Number((completed.reduce((sum, item) => sum + scoreOf(item.overallScore), 0) / completed.length).toFixed(1))
    : 0;

  return {
    stats: {
      totalInterviews: interviews.length,
      totalQuestions: interviews.reduce((sum, item) => sum + (item.questions || []).length, 0),
      completed: completed.length,
      averageScore,
    },
    technicalData: averageCriteria(technical),
    hrData: averageCriteria(hr),
    technicalCount: technical.length,
    hrCount: hr.length,
  };
};
