import { test } from "node:test";
import assert from "node:assert/strict";
import { averageCriteria, buildInterviewStats, computeOverallScore } from "../utils/interviewScore.js";

const q = (score, extra = {}) => ({ feedback: { score, correctness: score, clarity: score, ...extra } });

test("overall interview score = average of answer scores, computed in code", () => {
  assert.equal(computeOverallScore([q(80), q(60), q(70)]), 70);
  assert.equal(computeOverallScore([q(81), q(82)]), 82); // 81.5 rounds up
  assert.equal(computeOverallScore([q(0), q(100)]), 50);
  assert.equal(computeOverallScore([]), 0);
  assert.equal(computeOverallScore([{ feedback: {} }, q(90)]), 45); // missing score counts as 0
});

test("criteria averages cover all 8 criteria over every question", () => {
  const data = averageCriteria([{ questions: [q(80), q(60)] }, { questions: [q(70)] }]);
  assert.equal(data.length, 8);
  assert.deepEqual(data[0], { skill: "Correctness", score: 70 });
  assert.deepEqual(data[1], { skill: "Clarity", score: 70 });
  assert.deepEqual(data[2], { skill: "Relevance", score: 0 });
  assert.deepEqual(averageCriteria([]).map((d) => d.score), [0, 0, 0, 0, 0, 0, 0, 0]);
});

test("dashboard stats: only completed interviews count towards averages", () => {
  const result = buildInterviewStats([
    { type: "technical", status: "completed", overallScore: 80, questions: [q(80), q(80)] },
    { type: "hr", status: "completed", overallScore: 61, questions: [q(61)] },
    { type: "technical", status: "in-progress", overallScore: 0, questions: [q(10), {}, {}] },
  ]);
  assert.deepEqual(result.stats, { totalInterviews: 3, totalQuestions: 6, completed: 2, averageScore: 70.5 });
  assert.equal(result.technicalCount, 1);
  assert.equal(result.hrCount, 1);
  assert.equal(result.technicalData[0].score, 80); // the in-progress interview is ignored
  assert.equal(result.hrData[0].score, 61);
});
