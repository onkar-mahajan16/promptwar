import test from "node:test"; import assert from "node:assert/strict";
import { createLimiter } from "../lib/ratelimit.js";
test("limits per key and resets after the window", () => {
  let t = 0; const l = createLimiter({ max: 2, windowMs: 1000, now: () => t });
  assert.equal(l.hit("a"), false); assert.equal(l.hit("a"), false); assert.equal(l.hit("a"), true);
  assert.equal(l.hit("b"), false); t = 1001; assert.equal(l.hit("a"), false);
});
