#!/usr/bin/env node
// mendserp serve [--port 8787] — basic API mode for the future Flutter app.
// POST /v2/audits {url, securityConsent?, maxPages?} · POST /v2/compare {url, competitor} · GET /health
// SSRF-guarded, per-IP rate limited. Bind localhost by default.
import { createApiServer } from './lib/phase-a.mjs';
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]) || 8787;
const host = args.includes('--host') ? args[args.indexOf('--host') + 1] : '127.0.0.1';
createApiServer().listen(port, host, () =>
  console.log(`Mendserp API on http://${host}:${port} — POST /v2/audits, POST /v2/compare, GET /health`));
