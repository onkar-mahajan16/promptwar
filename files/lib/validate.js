// Pure validation and sanitisation. Everything from the client AND from the model passes through here.
export const GOALS = ["portrait", "social media post", "travel / landscape", "couple or group", "product", "event"];
export const SKILLS = ["beginner", "enthusiast", "advanced"];
export const FILTER_NAMES = ["Original", "Golden hour", "Film", "Pastel", "Fade", "Vivid", "Mono", "Noir", "Moody"];
export const JOINTS = ["head", "neck", "ls", "rs", "le", "re", "lw", "rw", "lh", "rh", "lk", "rk", "la", "ra"];
export const ACTIONS = ["none", "next_pose", "apply_settings", "capture", "start_live", "stop_live"];
export const MAX_IMAGE_B64 = 1_200_000;

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
export const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

const checkImage = x => {
  if (typeof x !== "string" || x.length < 100 || x.length > MAX_IMAGE_B64) return "Image size is not accepted.";
  if (!B64.test(x)) return "Image encoding is invalid.";
  const h = Buffer.from(x.slice(0, 8), "base64");
  return h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff ? null : "Image must be a JPEG.";
};
const IMAGES = { scene: 1, live: 1, compare: 2 };

/** Validate a parsed request object. Returns { value } or { error }. */
export function validateBody(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { error: "Invalid request." };
  if (!["scene", "live", "ask", "compare"].includes(b.mode)) return { error: "Unknown mode." };
  const v = { mode: b.mode, goal: GOALS.includes(b.goal) ? b.goal : "portrait",
    skill: SKILLS.includes(b.skill) ? b.skill : "beginner", notes: clean(b.notes, 200) };
  if (b.mode in IMAGES) {
    const im = b.images;
    if (!Array.isArray(im) || im.length !== IMAGES[b.mode]) return { error: `Exactly ${IMAGES[b.mode]} image(s) required.` };
    for (const x of im) { const e = checkImage(x); if (e) return { error: e }; }
    v.images = im;
    if (b.mode === "live") v.context = clean(b.context, 600);
  } else {
    v.question = clean(b.question, 300);
    if (v.question.length < 2) return { error: "Please type a question." };
    v.context = clean(b.context, 600);
    if (Array.isArray(b.images) && b.images.length) {
      if (b.images.length > 1) return { error: "At most 1 image allowed in ask mode." };
      const e = checkImage(b.images[0]); if (e) return { error: e };
      v.images = b.images;
    }
  }
  return { value: v };
}

/** Validate a raw JSON request body. Returns { value } or { error }. */
export function parseRequest(raw) {
  let b; try { b = JSON.parse(raw); } catch { return { error: "Invalid JSON." }; }
  return validateBody(b);
}

function sanitizePose(p) {
  if (!p || typeof p !== "object") return null;
  const out = { name: clean(p.name, 40), tip: clean(p.tip, 100) };
  for (const j of JOINTS) {
    const q = p[j]; if (!q || !Number.isFinite(+q.x) || !Number.isFinite(+q.y)) return null;
    out[j] = { x: num(q.x, 0, 1, .5), y: num(q.y, 0, 1, .5) };
  }
  return out;
}

function sanitizeLight(L = {}) {
  return {
    angle: (((Math.round(Number.isFinite(+L.angle) ? +L.angle : 0)) % 360) + 360) % 360,
    type: clean(L.type, 60), quality: clean(L.quality, 80), tip: clean(L.tip, 140),
  };
}

function sanitizeSettings(S = {}) {
  return {
    exposure_ev: Math.round(num(S.exposure_ev, -3, 3, 0) * 10) / 10,
    iso: Math.round(num(S.iso, 100, 3200, 400) / 100) * 100,
    white_balance_k: Math.round(num(S.white_balance_k, 2500, 8500, 5500) / 100) * 100,
    zoom: Math.round(num(S.zoom, 1, 5, 1) * 10) / 10,
    filter: FILTER_NAMES.includes(S.filter) ? S.filter : "Original",
  };
}

/** Never trust model output: clamp numbers, cap strings, whitelist enums, require every joint. */
export function sanitizeScene(o) {
  if (!o || typeof o !== "object") return null;
  const R = o.recommendations || {};
  const poses = (Array.isArray(o.poses) ? o.poses : []).slice(0, 3).map(sanitizePose).filter(Boolean);
  const light = sanitizeLight(o.light);
  if (!light.type && !poses.length) return null;
  return {
    scene: clean(o.scene, 120), summary: clean(o.summary, 200), light, poses,
    recommendations: {
      settings: sanitizeSettings(R.settings),
      composition: (Array.isArray(R.composition) ? R.composition : []).slice(0, 4).map(x => clean(x, 120)).filter(Boolean),
      camera_tip: clean(R.camera_tip, 140),
    },
  };
}

export function sanitizeLive(o) {
  if (!o || typeof o !== "object") return null;
  const pose = sanitizePose(o.pose);
  const light = sanitizeLight(o.light);
  const cue = clean(o.cue, 160);
  if (!pose && !cue) return null;
  const score = Math.round(num(o.score, 0, 100, 50));
  return {
    light, pose, cue, score,
    ready: Boolean(o.ready) || score >= 78,
    settings: sanitizeSettings(o.settings),
  };
}

export function sanitizeAnswer(o) {
  const a = clean(o?.answer, 600);
  if (!a) return null;
  const out = { answer: a };
  if (ACTIONS.includes(o.action) && o.action !== "none") out.action = o.action;
  const pose = sanitizePose(o.pose);
  if (pose) out.pose = pose;
  if (o.settings && typeof o.settings === "object") out.settings = sanitizeSettings(o.settings);
  return out;
}

export function sanitizeCompare(o) {
  if (!o || typeof o !== "object") return null;
  const list = (a, n, m) => (Array.isArray(a) ? a : []).slice(0, n).map(x => clean(x, m)).filter(Boolean);
  const out = { before_score: Math.round(num(o.before_score, 0, 100, 0)), after_score: Math.round(num(o.after_score, 0, 100, 0)),
    improved: list(o.improved, 4, 120), still_to_fix: list(o.still_to_fix, 3, 120), summary: clean(o.summary, 200) };
  return out.summary ? out : null;
}
