/** Mean absolute pixel difference (0-1) between two equal-length RGBA buffers, for skipping identical frames in Live mode. */
export function frameDiff(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 1;
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) { sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
  return n ? sum / (n * 255) : 1;
}
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Where to draw the light-source outline (percent of frame) for a "light comes from" angle in degrees. */
export function lightPos(angle) {
  const a = (angle * Math.PI) / 180;
  return { x: clamp(50 + 46 * Math.sin(a), 8, 92), y: clamp(50 - 46 * Math.cos(a), 8, 92) };
}

/** Largest box of aspect ratio `a` (w/h) that fits inside sw x sh. `a` of 0 means "fill". */
export function fitBox(sw, sh, a) {
  const r = a || sw / sh; let w = sw, h = sw / r;
  if (h > sh) { h = sh; w = sh * r; }
  return { w, h };
}

/** Combine filter, manual controls and hardware flags into the final look. Software fallbacks apply only when the camera has no hardware control. */
export function effective(f, v, hw) {
  const k = hw.wb ? 0 : (v.wb - 5500) / 3000;
  return {
    f: { ...f, b: (f.b || 1) * (hw.exp ? 1 : 2 ** (v.exp * .6)) * (hw.iso ? 1 : (v.iso / 400) ** .35),
      n: (f.n || 0) + (hw.iso ? 0 : Math.max(0, (v.iso - 400) / 3200 * .09)) },
    wb: { tint: k > 0 ? "#ff9a3c" : "#4a7dff", blend: "soft-light", ta: Math.min(.6, Math.abs(k) * .45) },
    z: hw.zoom ? 1 : v.zoom,
  };
}

/** In-place per-pixel colour pipeline on RGBA data (brightness, contrast, saturation, grayscale, sepia, grain). */
export function filterPixels(d, f, rand = Math.random) {
  const B = f.b ?? 1, C = f.c ?? 1, S = f.s ?? 1, G = f.g || 0, SP = f.sp || 0, N = (f.n || 0) * 255;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * B, g = d[i + 1] * B, b = d[i + 2] * B;
    r = (r - 128) * C + 128; g = (g - 128) * C + 128; b = (b - 128) * C + 128;
    let l = .2126 * r + .7152 * g + .0722 * b;
    r = l + (r - l) * S; g = l + (g - l) * S; b = l + (b - l) * S;
    if (G) { l = .2126 * r + .7152 * g + .0722 * b; r += (l - r) * G; g += (l - g) * G; b += (l - b) * G; }
    if (SP) { const a = .393 * r + .769 * g + .189 * b, e = .349 * r + .686 * g + .168 * b, u = .272 * r + .534 * g + .131 * b; r += (a - r) * SP; g += (e - g) * SP; b += (u - b) * SP; }
    if (N) { const n = (rand() - .5) * N; r += n; g += n; b += n; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  return d;
}
