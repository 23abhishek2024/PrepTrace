import { test, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import { isAuth } from "../middleware/isAuth.js";
import { cookieOptions } from "../controllers/auth.controller.js";

process.env.JWT_SECRET = "test-secret";

const fakeRes = () => {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

const userWithVersion = (tokenVersion) => ({ _id: "u1", name: "A", tokenVersion });
const mockFindById = (user) =>
  mock.method(User, "findById", () => ({ select: async () => user }));

afterEach(() => mock.restoreAll());

test("isAuth accepts a valid cookie token and sets req.user", async () => {
  mockFindById(userWithVersion(0));
  const token = jwt.sign({ id: "u1", v: 0 }, process.env.JWT_SECRET);
  const req = { cookies: { token }, headers: {} };
  let nextCalled = false;
  await isAuth(req, fakeRes(), () => { nextCalled = true; });
  assert.ok(nextCalled);
  assert.equal(req.user._id, "u1");
});

test("isAuth accepts tokens from before token versions existed (v missing = 0)", async () => {
  mockFindById(userWithVersion(0));
  const token = jwt.sign({ id: "u1" }, process.env.JWT_SECRET);
  let nextCalled = false;
  await isAuth({ cookies: { token }, headers: {} }, fakeRes(), () => { nextCalled = true; });
  assert.ok(nextCalled);
});

test("after 'log out everywhere', older tokens are rejected", async () => {
  mockFindById(userWithVersion(1)); // version was bumped
  const oldToken = jwt.sign({ id: "u1", v: 0 }, process.env.JWT_SECRET);
  const res = fakeRes();
  await isAuth({ cookies: { token: oldToken }, headers: {} }, res, () => assert.fail("must not pass"));
  assert.equal(res.statusCode, 401);
});

test("isAuth: expired or forged tokens get 401 with a generic message", async () => {
  const expired = jwt.sign({ id: "u1", v: 0 }, process.env.JWT_SECRET, { expiresIn: -10 });
  const forged = jwt.sign({ id: "u1", v: 0 }, "wrong-secret");
  for (const token of [expired, forged]) {
    const res = fakeRes();
    await isAuth({ cookies: {}, headers: { authorization: `Bearer ${token}` } }, res, () => assert.fail());
    assert.equal(res.statusCode, 401);
    assert.ok(!/jwt|signature/i.test(res.body.message));
  }
});

test("cookie: httpOnly always; SameSite=None forces Secure", () => {
  const saved = { ...process.env };
  delete process.env.COOKIE_SAMESITE;
  process.env.NODE_ENV = "development";
  assert.deepEqual(cookieOptions(), { httpOnly: true, secure: false, sameSite: "lax" });
  process.env.COOKIE_SAMESITE = "none";
  assert.deepEqual(cookieOptions(), { httpOnly: true, secure: true, sameSite: "none" });
  process.env = saved;
});
