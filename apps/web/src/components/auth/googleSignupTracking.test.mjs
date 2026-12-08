import test from "node:test";
import assert from "node:assert/strict";
import { shouldTrackGoogleSignup, markGoogleSignupTracked, trackedKey } from "./googleSignupTracking.js";

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test("tracks a flagged new Google sign-up once", () => {
  const s = mem();
  const user = { id: "u1", newGoogleSignup: true };
  assert.equal(shouldTrackGoogleSignup(user, s), true);
  markGoogleSignupTracked("u1", s);
  assert.equal(s.getItem(trackedKey("u1")), "1");
  assert.equal(shouldTrackGoogleSignup(user, s), false);
});

test("ignores returning users and signed-out sessions", () => {
  assert.equal(shouldTrackGoogleSignup({ id: "u2", newGoogleSignup: false }, mem()), false);
  assert.equal(shouldTrackGoogleSignup({ id: null, newGoogleSignup: true }, mem()), false);
  assert.equal(shouldTrackGoogleSignup(undefined, mem()), false);
});

test("still tracks when storage is unavailable", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(shouldTrackGoogleSignup({ id: "u3", newGoogleSignup: true }, broken), true);
  assert.equal(shouldTrackGoogleSignup({ id: "u3", newGoogleSignup: true }, null), true);
  markGoogleSignupTracked("u3", broken);
});
