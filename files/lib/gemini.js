import { buildRequest } from "./prompts.js";
import { sanitizeScene, sanitizeLive, sanitizeAnswer, sanitizeCompare } from "./validate.js";
const SANITIZE = { scene: sanitizeScene, live: sanitizeLive, ask: sanitizeAnswer, compare: sanitizeCompare };

/** Gemini client. The key stays in memory on the server; errors never expose upstream details. */
export function createGemini({ apiKey, model = "gemini-3.5-flash-lite", fetchImpl = fetch, timeoutMs = 25000 }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is required");
  if (!/^[\w.-]+$/.test(model)) throw new Error("Invalid GEMINI_MODEL");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  return async function run(v) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const opts = { method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(buildRequest(v, model)) };
      let r = await fetchImpl(url, opts);
      if (r.status === 503) {
        await new Promise(ok => setTimeout(ok, 400));
        r = await fetchImpl(url, opts);
      }
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      const obj = JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text ?? "null");
      const out = SANITIZE[v.mode](obj);
      if (!out) throw new Error("empty model output");
      return out;
    } finally { clearTimeout(timer); }
  };
}
