# AAKSHA – AI Photography Coach

A camera PWA that uses **Gemini** to analyse your surroundings and recommend how to shoot them: light direction, pose outlines, composition tips and suggested camera settings, drawn directly on the viewfinder.

## Run
```
cp .env.example .env      # add GEMINI_API_KEY (https://aistudio.google.com/apikey)
npm start                 # Node 20+, zero dependencies
npm test                  # 22 tests, node:test
```
Open http://localhost:3000. Phones need HTTPS (Render, Railway, Cloud Run), because browsers only allow the camera on HTTPS or localhost.

## How Gemini is used
| Feature | Gemini call | Result |
|---|---|---|
| Environment button | `scene`: one downscaled frame + goal, level, style | Light direction and quality, 3 pose outlines (14 joints each), composition tips, suggested EXP/ISO/WB/zoom/filter |
| Tips → Apply | uses the `scene` result | Sets the camera controls and filter in one tap |
| Tips → Ask AAKSHA | `ask`: question + one-line scene summary | Short, specific answer, spoken if Voice assist is on |

Prompts and JSON schemas live in `lib/prompts.js` (server side, so the client cannot alter them). Structured output (`responseSchema`) keeps results renderable.

## Quality factors
**Problem statement alignment**
| Requirement | Where |
|---|---|
| AI photography guidance | Environment scan, Tips, Ask AAKSHA |
| Pose recommendations | Pose outlines on screen; Pose button cycles 3 ideas |
| Composition and framing | Grid, ratios, level, composition tips, subject placement from pose outline |
| Lighting analysis | Light-direction outline, lighting type/quality/fix |
| Real-time assistance | Live grid, level, exposure cues, on-demand scans, optional voice |
| Personalised suggestions | Goal, level and style notes are sent with every request |
| Beginner-friendly UI | Landing page, full-screen camera, everything else in Menu |
| Privacy-conscious | See Security. Camera on user action only; no microphone used |
| Gemini visual understanding and prompts | `lib/prompts.js`, `lib/gemini.js` |

**Security**: API key only on the server. Strict CSP (`script-src 'self'`, no inline scripts), `Permissions-Policy`, COOP/CORP, nosniff, HSTS behind HTTPS. Requests validated by whitelist (mode, goal, level), JPEG magic bytes, base64 check, size caps (1.7 MB body), JSON content-type. Per-IP rate limit, 25 s upstream timeout, generic error messages. Model output is sanitised (clamped numbers, whitelisted filter names, capped strings, all joints required) and rendered with `textContent` only. User text is wrapped as untrusted data in the prompt. Static server blocks path traversal and unknown file types. Nothing is logged or stored; frames are dropped after each reply. Set `TRUST_PROXY=1` only behind a trusted proxy.

**Code quality**: small modules (`server.js`, `lib/validate.js`, `prompts.js`, `gemini.js`, `ratelimit.js`, `public/core.js` for pure logic), dependency injection for testing, `npm run check`.

**Efficiency**: frames downscaled to 768 px for AI; scans are single-flight with a timeout; gzip and caching for static files; tilt updates throttled with `requestAnimationFrame`; heavy pixel filters run only at capture; no dependencies.

**Testing**: `npm test` covers validation, sanitisation, rate limiting, security headers, path traversal, error handling, Gemini client (timeout, bad output, key never in body) and the pure front-end maths.

**Accessibility**: skip link, landmarks, labelled controls, `aria-expanded` on panels, focus moved into the menu and returned on Esc, native dialogs, live-region announcements of every scan result (the outlines are also available as text in Tips), keyboard shortcuts (Space capture, E environment, P pose), `prefers-reduced-motion`, 44 px touch targets, optional spoken guidance.

## Known limits
- Hardware ISO/exposure/focus/WB/zoom need a browser that exposes them (mostly Chrome on Android); otherwise they are simulated (focus is unavailable).
- Pose and light outlines depend on model accuracy. Tap the frame to hide them.
- Not yet covered by automated tests: the camera UI itself (needs a browser test runner and a real or fake camera).
