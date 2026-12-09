// AAKSHA server: static hosting + a hardened proxy to Gemini. Nothing is logged or stored.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { parseRequest } from "./lib/validate.js";
import { createLimiter } from "./lib/ratelimit.js";
import { createGemini } from "./lib/gemini.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "media-src 'self' blob:", "connect-src 'self'",
  "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "object-src 'none'"].join("; ");
const MAX_BODY = 1_700_000;

const json = (res, code, obj, extra = {}) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra }); res.end(JSON.stringify(obj)); };
function readBody(req, max) {
  return new Promise((ok, no) => {
    let n = 0, over = false; const chunks = [];
    req.on("data", d => { n += d.length; if (n > max) { over = true; } else if (!over) chunks.push(d); });
    req.on("end", () => over ? no(Object.assign(new Error("too large"), { status: 413 })) : ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", no);
  });
}

export function createApp({ gemini, limiter = createLimiter(), publicDir = path.join(HERE, "public"), trustProxy = false } = {}) {
  const gz = new Map();
  async function serveStatic(req, res, pathname) {
    let p; try { p = decodeURIComponent(pathname); } catch { return json(res, 400, { error: "Bad path." }); }
    if (p === "/") p = "/index.html";
    const file = path.join(publicDir, p), rel = path.relative(publicDir, file);
    const ext = path.extname(file);
    if (p.includes("\0") || rel.startsWith("..") || path.isAbsolute(rel) || !MIME[ext]) return json(res, 404, { error: "Not found." });
    let st; try { st = await fs.stat(file); if (!st.isFile()) throw 0; } catch { return json(res, 404, { error: "Not found." }); }
    const headers = { "Content-Type": MIME[ext], "Cache-Control": ext === ".html" || p === "/sw.js" ? "no-cache" : "public, max-age=3600" };
    let body = await fs.readFile(file);
    if (/\b(html|js|css|svg|json)\b/.test(MIME[ext]) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
      const k = `${file}:${st.mtimeMs}`; if (!gz.has(k)) gz.set(k, zlib.gzipSync(body));
      body = gz.get(k); headers["Content-Encoding"] = "gzip"; headers.Vary = "Accept-Encoding";
    }
    res.writeHead(200, { ...headers, "Content-Length": body.length }); res.end(req.method === "HEAD" ? undefined : body);
  }

  return http.createServer(async (req, res) => {
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (req.headers["x-forwarded-proto"] === "https") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname === "/api/analyze") {
        if (req.method !== "POST") return json(res, 405, { error: "Use POST." }, { Allow: "POST" });
        if (!/^application\/json/i.test(req.headers["content-type"] || "")) return json(res, 415, { error: "Send JSON." });
        const ip = (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "?";
        if (limiter.hit(ip)) return json(res, 429, { error: "Too many requests. Please wait a minute." }, { "Retry-After": "60" });
        if (!gemini) return json(res, 503, { error: "The assistant is not configured on this server." });
        let raw; try { raw = await readBody(req, MAX_BODY); } catch (e) {
          res.on("finish", () => req.destroy()); return json(res, e.status || 400, { error: "Request too large." }, { Connection: "close" });
        }
        const { value, error } = parseRequest(raw);
        if (error) return json(res, 400, { error });
        try { return json(res, 200, await gemini(value)); }
        catch { return json(res, 502, { error: "The assistant is unavailable. Please try again." }); }
      }
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "Method not allowed." }, { Allow: "GET, HEAD" });
      return await serveStatic(req, res, pathname);
    } catch { if (!res.headersSent) json(res, 500, { error: "Server error." }); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile?.(); } catch { /* no .env file */ }
  const key = process.env.GEMINI_API_KEY;
  const gemini = key ? createGemini({ apiKey: key, model: process.env.GEMINI_MODEL || undefined }) : null;
  if (!gemini) console.warn("GEMINI_API_KEY is not set: the app will load but the AI assistant is disabled.");
  const port = Number(process.env.PORT) || 3000;
  createApp({ gemini, trustProxy: process.env.TRUST_PROXY === "1" }).listen(port, () => console.log(`AAKSHA on http://localhost:${port}`));
}
