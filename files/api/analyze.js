// Vercel Serverless Function for POST /api/analyze
import { createLimiter } from "../lib/ratelimit.js";
import { createGemini } from "../lib/gemini.js";
import { createAnalyzeHandler, setSecurityHeaders } from "../lib/analyze.js";

const limiter = createLimiter({ max: 60 });
const key = process.env.GEMINI_API_KEY;
const gemini = key ? createGemini({ apiKey: key, model: process.env.GEMINI_MODEL || undefined }) : null;
const handleAnalyze = createAnalyzeHandler({ gemini, limiter, trustProxy: true });

export default async function handler(req, res) {
  setSecurityHeaders(req, res);
  return handleAnalyze(req, res);
}

