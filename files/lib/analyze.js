// Shared /api/analyze handler used by the standalone Node server, Vercel, and Netlify functions.
import { parseRequest, validateBody } from "./validate.js";

export const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self'",
  "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'",
].join("; ");

export const MAX_BODY = 3_000_000;

export const SECURITY_HEADERS = {
  "Content-Security-Policy": CSP,
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export const json = (res, code, obj, extra = {}) => {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra });
  res.end(JSON.stringify(obj));
};

export function setSecurityHeaders(req, res) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (req.headers["x-forwarded-proto"] === "https") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
}

function readBody(req, max) {
  return new Promise((ok, no) => {
    let n = 0, over = false; const chunks = [];
    req.on("data", d => { n += d.length; if (n > max) { over = true; } else if (!over) chunks.push(d); });
    req.on("end", () => over ? no(Object.assign(new Error("too large"), { status: 413 })) : ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", no);
  });
}

/** Transport-agnostic /api/analyze evaluator returning { status, headers, body }. */
export async function evaluateAnalyze({ method, contentType, ip, rawBody, parsedBody, gemini, limiter }) {
  if (method !== "POST") return { status: 405, headers: { Allow: "POST" }, body: { error: "Use POST." } };
  if (!/^application\/json/i.test(contentType || "")) return { status: 415, headers: {}, body: { error: "Send JSON." } };
  if (limiter.hit(ip || "?")) return { status: 429, headers: { "Retry-After": "60" }, body: { error: "Too many requests. Please wait a minute." } };
  if (!gemini) return { status: 503, headers: {}, body: { error: "The assistant is not configured on this server." } };

  let parsed;
  if (parsedBody !== undefined) {
    parsed = validateBody(parsedBody);
  } else {
    if (Buffer.byteLength(rawBody || "", "utf8") > MAX_BODY) return { status: 413, headers: {}, body: { error: "Request too large." } };
    parsed = parseRequest(rawBody);
  }
  if (parsed.error) return { status: 400, headers: {}, body: { error: parsed.error } };
  try { return { status: 200, headers: {}, body: await gemini(parsed.value) }; }
  catch { return { status: 502, headers: {}, body: { error: "The assistant is unavailable. Please try again." } }; }
}

export function createAnalyzeHandler({ gemini, limiter, trustProxy = false }) {
  return async function handleAnalyze(req, res) {
    const ip = (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket?.remoteAddress || "?";
    let rawBody, parsedBody;
    if (req.body !== undefined) {
      if (typeof req.body === "string") rawBody = req.body;
      else parsedBody = req.body;
    } else if (req.method === "POST" && /^application\/json/i.test(req.headers["content-type"] || "")) {
      try { rawBody = await readBody(req, MAX_BODY); }
      catch (e) { res.on("finish", () => req.destroy?.()); return json(res, e.status || 400, { error: "Request too large." }, { Connection: "close" }); }
    }
    const out = await evaluateAnalyze({
      method: req.method, contentType: req.headers["content-type"], ip, rawBody, parsedBody, gemini, limiter,
    });
    return json(res, out.status, out.body, out.headers);
  };
}

