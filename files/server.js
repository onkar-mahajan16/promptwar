// AAKSHA server: static hosting + a hardened proxy to Gemini. Nothing is logged or stored.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createLimiter } from "./lib/ratelimit.js";
import { createGemini } from "./lib/gemini.js";
import { createAnalyzeHandler, json, setSecurityHeaders } from "./lib/analyze.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };

export function createApp({ gemini, limiter = createLimiter({ max: 60 }), publicDir = path.join(HERE, "public"), trustProxy = false } = {}) {
  const gz = new Map();
  const handleAnalyze = createAnalyzeHandler({ gemini, limiter, trustProxy });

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
    setSecurityHeaders(req, res);
    try {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname === "/api/analyze") return await handleAnalyze(req, res);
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
