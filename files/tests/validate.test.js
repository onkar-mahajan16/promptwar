import test from "node:test"; import assert from "node:assert/strict";
import { parseRequest, sanitizeScene, sanitizeLive, sanitizeAnswer, sanitizeCompare, clean } from "../lib/validate.js";
import { jpeg, rawScene, joint } from "./helpers.js";
const req = o => parseRequest(JSON.stringify(o));

test("accepts a valid scene request and whitelists goal/skill", () => {
  const r = req({ mode: "scene", images: [jpeg], goal: "portrait", skill: "advanced", notes: "moody" });
  assert.equal(r.value.skill, "advanced"); assert.deepEqual(r.value.images, [jpeg]);
  assert.equal(req({ mode: "scene", images: [jpeg], goal: "hack", skill: "x" }).value.goal, "portrait");
});
test("rejects bad JSON, unknown modes and removed modes", () => {
  assert.ok(parseRequest("{nope").error); assert.ok(req({ mode: "evil" }).error); assert.ok(req({ mode: "analyze" }).error); assert.ok(parseRequest("[]").error);
});
test("rejects non-JPEG, bad base64, wrong counts and oversized images", () => {
  assert.ok(req({ mode: "scene", images: [Buffer.alloc(300, 1).toString("base64")] }).error);
  assert.ok(req({ mode: "scene", images: ["not base64!!" + "a".repeat(200)] }).error);
  assert.ok(req({ mode: "scene", images: [] }).error); assert.ok(req({ mode: "scene", images: [jpeg, jpeg] }).error);
  assert.ok(req({ mode: "scene", images: ["A".repeat(1_300_000)] }).error);
});
test("strips control characters and caps note length", () => {
  assert.equal(clean("a\u0000b\nc", 10), "a b c");
  assert.equal(req({ mode: "scene", images: [jpeg], notes: "x".repeat(999) }).value.notes.length, 200);
});
test("ask mode needs a question and keeps context short", () => {
  assert.ok(req({ mode: "ask", question: " " }).error);
  const v = req({ mode: "ask", question: "Closer?", context: "c".repeat(900) }).value; assert.equal(v.context.length, 600);
});
test("sanitizeScene clamps numbers, enums and strings", () => {
  const raw = rawScene(); raw.light.angle = 725; raw.poses[0].head = { x: 9, y: -4 };
  raw.recommendations.settings = { exposure_ev: 99, iso: 99999, white_balance_k: 1, zoom: 50, filter: "<script>" }; raw.summary = "s".repeat(999);
  const o = sanitizeScene(raw);
  assert.equal(o.light.angle, 5); assert.deepEqual(o.poses[0].head, { x: 1, y: 0 });
  assert.deepEqual(o.recommendations.settings, { exposure_ev: 3, iso: 3200, white_balance_k: 2500, zoom: 5, filter: "Original" });
  assert.equal(o.summary.length, 200);
});
test("sanitizeScene drops poses with missing joints and rejects empty output", () => {
  const raw = rawScene(); delete raw.poses[1].lk; assert.equal(sanitizeScene(raw).poses.length, 2);
  assert.equal(sanitizeScene(null), null); assert.equal(sanitizeScene({ light: {}, poses: [] }), null);
});
test("sanitizeAnswer", () => { assert.deepEqual(sanitizeAnswer({ answer: " Step closer. " }), { answer: "Step closer." }); assert.equal(sanitizeAnswer({}), null); });
test("compare needs exactly two valid JPEGs", () => {
  assert.equal(req({ mode: "compare", images: [jpeg, jpeg] }).value.images.length, 2);
  assert.ok(req({ mode: "compare", images: [jpeg] }).error); assert.ok(req({ mode: "compare", images: [jpeg, "zzz"] }).error);
});
test("sanitizeCompare clamps scores and caps lists", () => {
  const o = sanitizeCompare({ before_score: -5, after_score: 250, improved: ["a", "b", "c", "d", "e"], still_to_fix: [], summary: "Nice." });
  assert.equal(o.before_score, 0); assert.equal(o.after_score, 100); assert.equal(o.improved.length, 4); assert.equal(sanitizeCompare({ summary: "" }), null);
});
test("live mode validates 1 JPEG and sanitizeLive clamps score and sets ready", () => {
  assert.equal(req({ mode: "live", images: [jpeg], context: "prev" }).value.mode, "live");
  assert.ok(req({ mode: "live", images: [] }).error);
  const pose = rawScene().poses[0];
  const o = sanitizeLive({ light: { angle: 90, type: "window" }, pose, cue: "Turn slightly left", score: 120, ready: false, settings: { filter: "Film" } });
  assert.equal(o.score, 100); assert.equal(o.ready, true); assert.equal(o.pose.name, "Pose 1"); assert.equal(o.settings.filter, "Film");
});
test("ask mode accepts optional image and sanitizeAnswer validates optional action/pose", () => {
  const v = req({ mode: "ask", question: "Give me a pose", images: [jpeg] }).value;
  assert.equal(v.images.length, 1);
  const a = sanitizeAnswer({ answer: "Try this pose.", action: "apply_settings", pose: rawScene().poses[0], settings: { filter: "Moody" } });
  assert.equal(a.action, "apply_settings"); assert.equal(a.pose.name, "Pose 1"); assert.equal(a.settings.filter, "Moody");
  assert.equal(sanitizeAnswer({ answer: "Ok", action: "evil" }).action, undefined);
  assert.deepEqual(sanitizeAnswer({ answer: "Ok", action: "none", pose: { head: joint } }), { answer: "Ok" });
});
