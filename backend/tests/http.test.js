// Whole-app checks over real HTTP, without a database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";
let server;
let base;

before(async () => {
  mongoose.set("bufferCommands", false);
  const { default: app } = await import("../app.js");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const post = (path, body, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("security headers are set (helmet)", async () => {
  const res = await fetch(base + "/");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(res.headers.get("content-security-policy"));
  assert.equal(res.headers.get("x-powered-by"), null);
});

test("health check reports the database state", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.status, 503); // no MongoDB in unit tests
  assert.deepEqual(await res.json(), { status: "degraded", db: false });
});

test("protected routes need a login", async () => {
  const res = await post("/api/interview/start", { type: "technical", role: "Backend Developer" });
  assert.equal(res.status, 401);
  const bad = await post("/api/interview/start", {}, { Authorization: "Bearer not-a-real-token" });
  assert.equal(bad.status, 401);
  const body = await bad.json();
  assert.ok(!/jwt|malformed/i.test(body.message), "no library error text leaks to the user");
});

test("invalid JSON gives 400, unknown routes give 404", async () => {
  const res = await post("/api/auth/login", "{not json");
  assert.equal(res.status, 400);
  const missing = await fetch(base + "/api/nope");
  assert.equal(missing.status, 404);
});

test("login is rate limited: the 11th attempt in 15 minutes gets 429", async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await post("/api/auth/login", { email: "", password: "" }); // 400 before any DB call
    statuses.push(res.status);
  }
  assert.deepEqual(statuses.slice(0, 9), new Array(9).fill(400)); // one attempt was used by the JSON test
  assert.equal(statuses[10], 429);
});
