#!/usr/bin/env node
// mendserp compare <your-url> <competitor-url> [--json] [--out file.md] [--security-consent]
import { writeFile } from 'node:fs/promises';
import { autoAudit } from './lib/auto.mjs';
import { compareAudits, renderCompareMarkdown } from './lib/phase-a.mjs';
const args = process.argv.slice(2);
const urls = args.filter(a => /^https?:\/\//.test(a));
if (urls.length < 2) { console.error('Usage: mendserp compare <your-url> <competitor-url> [--json] [--out report.md]'); process.exit(2); }
const opts = { maxPages: 30, securityConsent: args.includes('--security-consent') };
const you = await autoAudit(urls[0], opts);
const rival = await autoAudit(urls[1], opts);
const cmp = compareAudits(you, rival);
const outIdx = args.indexOf('--out');
if (outIdx > -1) await writeFile(args[outIdx + 1], renderCompareMarkdown(cmp));
console.log(args.includes('--json') ? JSON.stringify(cmp, null, 2) : renderCompareMarkdown(cmp));
