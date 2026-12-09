// Netlify Function (v2) for POST /api/analyze
import { createLimiter } from "../../lib/ratelimit.js";
import { createGemini } from "../../lib/gemini.js";
import { evaluateAnalyze, MAX_BODY, SECURITY_HEADERS } from "../../lib/analyze.js";

const limiter = createLimiter({ max: 60 });
const getEnv = k => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];

export function createNetlifyHandler({ gemini, lim = limiter } = {}) {
  return async function handler(req, context = {}) {
    let activeGemini = gemini;
    if (activeGemini === undefined) {
      const key = getEnv("GEMINI_API_KEY");
      activeGemini = key ? createGemini({ apiKey: key, model: getEnv("GEMINI_MODEL") || undefined }) : null;
    }
    const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
    const contentType = req.headers.get("content-type") || "";
    let rawBody = "";
    if (req.method === "POST" && /^application\/json/i.test(contentType)) {
      const len = Number(req.headers.get("content-length") || 0);
      if (len > MAX_BODY) {
        return new Response(JSON.stringify({ error: "Request too large." }), {
          status: 413,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS },
        });
      }
      rawBody = await req.text();
    }
    const out = await evaluateAnalyze({ method: req.method, contentType, ip, rawBody, gemini: activeGemini, limiter: lim });
    return new Response(JSON.stringify(out.body), {
      status: out.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS, ...out.headers },
    });
  };
}

export default createNetlifyHandler();
export const config = { path: "/api/analyze" };

