import test from "node:test"; import assert from "node:assert/strict";
import { clamp, lightPos, fitBox, effective, filterPixels, frameDiff } from "../public/core.js";
test("clamp", () => { assert.equal(clamp(5, 0, 3), 3); assert.equal(clamp(-1, 0, 3), 0); });
test("frameDiff detects identical vs changed frames", () => {
  const a = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
  const b = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
  const c = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]);
  assert.equal(frameDiff(a, b), 0);
  assert.ok(frameDiff(a, c) > 0.5);
});
test("lightPos places the light on the side it comes from", () => {
  const l = lightPos(270); assert.equal(l.x, 8); assert.equal(Math.round(l.y), 50); assert.ok(lightPos(90).x > 90); assert.ok(lightPos(0).y < 10); assert.ok(lightPos(180).y > 90);
});
test("fitBox letterboxes correctly", () => {
  assert.deepEqual(fitBox(400, 800, 1), { w: 400, h: 400 }); assert.deepEqual(fitBox(800, 400, 1), { w: 400, h: 400 }); assert.deepEqual(fitBox(300, 600, 0), { w: 300, h: 600 });
});
test("effective: software fallback only when hardware is missing", () => {
  const v = { exp: 1, iso: 1600, wb: 7000, zoom: 2 };
  const sw = effective({}, v, {}); assert.ok(sw.f.b > 1); assert.ok(sw.f.n > 0); assert.equal(sw.wb.tint, "#ff9a3c"); assert.equal(sw.z, 2);
  const hw = effective({}, v, { exp: 1, iso: 1, wb: 1, zoom: 1 }); assert.equal(hw.f.b, 1); assert.equal(hw.f.n, 0); assert.equal(hw.wb.ta, 0); assert.equal(hw.z, 1);
});
test("filterPixels: grayscale equalises channels, grain is deterministic with a fixed rand", () => {
  const d = filterPixels(new Uint8ClampedArray([200, 100, 50, 255]), { g: 1 }); assert.equal(d[0], d[1]); assert.equal(d[1], d[2]); assert.equal(d[3], 255);
  const g = filterPixels(new Uint8ClampedArray([100, 100, 100, 255]), { n: .1 }, () => 1); assert.ok(g[0] > 100);
});
