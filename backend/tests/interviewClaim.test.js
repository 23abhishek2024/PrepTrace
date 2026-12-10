// The "claim" that stops one interview question from being scored twice.
import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import Interview from "../models/interview.model.js";
import { submitAnswer, endInterview } from "../controllers/interview.controller.js";

const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};
const req = (body) => ({ user: { _id: "u1" }, body });

const fakeInterview = (overrides = {}) => ({
  _id: "i1",
  role: "Backend Developer",
  type: "technical",
  status: "in-progress",
  currentQuestion: 0,
  processingSince: new Date(),
  questions: [
    { question: "What is a closure?", difficulty: "easy", feedback: {} },
    { question: "Explain the event loop.", difficulty: "medium", feedback: {} },
  ],
  saved: 0,
  async save() { this.saved++; },
  ...overrides,
});

afterEach(() => mock.restoreAll());

test("the claim is one atomic findOneAndUpdate on an in-progress, unclaimed interview of this user", async () => {
  let filter, update;
  mock.method(Interview, "findOneAndUpdate", async (f, u) => { filter = f; update = u; return fakeInterview(); });
  await submitAnswer(req({ interviewId: "i1", answer: "" }), fakeRes());
  assert.equal(filter._id, "i1");
  assert.equal(filter.userId, "u1");
  assert.equal(filter.status, "in-progress");
  assert.deepEqual(filter.$or[0], { processingSince: null });
  assert.ok(update.$set.processingSince instanceof Date);
});

test("a second request while the first is scoring gets 409, not a second score", async () => {
  mock.method(Interview, "findOneAndUpdate", async () => null); // someone else holds the claim
  mock.method(Interview, "findOne", async () => ({ status: "in-progress" }));
  const res = fakeRes();
  await submitAnswer(req({ interviewId: "i1", answer: "A closure is..." }), res);
  assert.equal(res.statusCode, 409);
});

test("answering a finished interview gives 400; someone else's interview gives 404", async () => {
  mock.method(Interview, "findOneAndUpdate", async () => null);
  const findOne = mock.method(Interview, "findOne", async () => ({ status: "completed" }));
  let res = fakeRes();
  await submitAnswer(req({ interviewId: "i1", answer: "x" }), res);
  assert.equal(res.statusCode, 400);

  findOne.mock.mockImplementation(async () => null);
  res = fakeRes();
  await submitAnswer(req({ interviewId: "i1", answer: "x" }), res);
  assert.equal(res.statusCode, 404);
});

test("a skipped answer scores 0, moves to the next question and releases the claim in the same save", async () => {
  const interview = fakeInterview();
  mock.method(Interview, "findOneAndUpdate", async () => interview);
  const res = fakeRes();
  await submitAnswer(req({ interviewId: "i1", answer: "" }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.completed, false);
  assert.equal(interview.currentQuestion, 1);
  assert.equal(interview.questions[0].feedback.score, 0);
  assert.equal(interview.processingSince, null);
  assert.equal(interview.saved, 1);
});

test("if saving fails, the claim is released and the user gets a generic 500", async () => {
  const interview = fakeInterview({ async save() { throw new Error("disk full on db-7"); } });
  mock.method(Interview, "findOneAndUpdate", async () => interview);
  const release = mock.method(Interview, "updateOne", async () => ({}));
  mock.method(console, "error", () => {});
  const res = fakeRes();
  await submitAnswer(req({ interviewId: "i1", answer: "" }), res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, "Something went wrong. Please try again.");
  assert.equal(release.mock.callCount(), 1);
  assert.deepEqual(release.mock.calls[0].arguments[1], { $set: { processingSince: null } });
});

test("ending a finished interview again (double click) just returns it", async () => {
  mock.method(Interview, "findOneAndUpdate", async () => null);
  const done = { status: "completed", overallScore: 70 };
  mock.method(Interview, "findOne", async () => done);
  const res = fakeRes();
  await endInterview(req({ interviewId: "i1" }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.interview, done);
});

test("ending with no answers deletes the interview", async () => {
  mock.method(Interview, "findOneAndUpdate", async () => fakeInterview());
  const del = mock.method(Interview, "deleteOne", async () => ({}));
  const res = fakeRes();
  await endInterview(req({ interviewId: "i1", answer: "" }), res);
  assert.equal(res.body.discarded, true);
  assert.equal(del.mock.callCount(), 1);
});
