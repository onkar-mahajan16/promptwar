import { buildRequest } from "./prompts.js";
import { sanitizeScene, sanitizeAnswer } from "./validate.js";

/** Gemini client. The key stays in memory on the server; errors never expose upstream details. */
export function createGemini({ apiKey, model = "gemini-2.5-flash", fetchImpl = fetch, timeoutMs = 25000 }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is required");
  if (!/^[\w.-]+$/.test(model)) throw new Error("Invalid GEMINI_MODEL");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  return async function run(v) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { method: "POST", signal: ctl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(buildRequest(v)) });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      const obj = JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text ?? "null");
      const out = v.mode === "scene" ? sanitizeScene(obj) : sanitizeAnswer(obj);
      if (!out) throw new Error("empty model output");
      return out;
    } finally { clearTimeout(timer); }
  };
}
