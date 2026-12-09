// Pure validation and sanitisation. Everything from the client AND from the model passes through here.
export const GOALS = ["portrait", "social media post", "travel / landscape", "couple or group", "product", "event"];
export const SKILLS = ["beginner", "enthusiast", "advanced"];
export const FILTER_NAMES = ["Original", "Golden hour", "Film", "Pastel", "Fade", "Vivid", "Mono", "Noir", "Moody"];
export const JOINTS = ["head", "neck", "ls", "rs", "le", "re", "lw", "rw", "lh", "rh", "lk", "rk", "la", "ra"];
export const MAX_IMAGE_B64 = 1_200_000;

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
export const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** Validate a raw request body. Returns { value } or { error }. */
export function parseRequest(raw) {
  let b; try { b = JSON.parse(raw); } catch { return { error: "Invalid JSON." }; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "Invalid request." };
  if (!["scene", "ask"].includes(b.mode)) return { error: "Unknown mode." };
  const v = { mode: b.mode, goal: GOALS.includes(b.goal) ? b.goal : "portrait",
    skill: SKILLS.includes(b.skill) ? b.skill : "beginner", notes: clean(b.notes, 200) };
  if (b.mode === "scene") {
    const im = b.images;
    if (!Array.isArray(im) || im.length !== 1 || typeof im[0] !== "string") return { error: "Exactly one image is required." };
    if (im[0].length < 100 || im[0].length > MAX_IMAGE_B64) return { error: "Image size is not accepted." };
    if (!B64.test(im[0])) return { error: "Image encoding is invalid." };
    const h = Buffer.from(im[0].slice(0, 8), "base64");
    if (!(h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff)) return { error: "Image must be a JPEG." };
    v.image = im[0];
  } else {
    v.question = clean(b.question, 300);
    if (v.question.length < 2) return { error: "Please type a question." };
    v.context = clean(b.context, 600);
  }
  return { value: v };
}

/** Never trust model output: clamp numbers, cap strings, whitelist enums, require every joint. */
export function sanitizeScene(o) {
  if (!o || typeof o !== "object") return null;
  const L = o.light || {}, R = o.recommendations || {}, S = R.settings || {};
  const poses = (Array.isArray(o.poses) ? o.poses : []).slice(0, 3).map(p => {
    const out = { name: clean(p?.name, 40), tip: clean(p?.tip, 100) };
    for (const j of JOINTS) {
      const q = p?.[j]; if (!q || !Number.isFinite(+q.x) || !Number.isFinite(+q.y)) return null;
      out[j] = { x: num(q.x, 0, 1, .5), y: num(q.y, 0, 1, .5) };
    }
    return out;
  }).filter(Boolean);
  const light = { angle: (((Math.round(Number.isFinite(+L.angle) ? +L.angle : 0)) % 360) + 360) % 360, type: clean(L.type, 60), quality: clean(L.quality, 80), tip: clean(L.tip, 140) };
  if (!light.type && !poses.length) return null;
  return {
    scene: clean(o.scene, 120), summary: clean(o.summary, 200), light, poses,
    recommendations: {
      settings: {
        exposure_ev: Math.round(num(S.exposure_ev, -3, 3, 0) * 10) / 10,
        iso: Math.round(num(S.iso, 100, 3200, 400) / 100) * 100,
        white_balance_k: Math.round(num(S.white_balance_k, 2500, 8500, 5500) / 100) * 100,
        zoom: Math.round(num(S.zoom, 1, 5, 1) * 10) / 10,
        filter: FILTER_NAMES.includes(S.filter) ? S.filter : "Original",
      },
      composition: (Array.isArray(R.composition) ? R.composition : []).slice(0, 4).map(x => clean(x, 120)).filter(Boolean),
      camera_tip: clean(R.camera_tip, 140),
    },
  };
}
export function sanitizeAnswer(o) { const a = clean(o?.answer, 600); return a ? { answer: a } : null; }
