#!/usr/bin/env node
// Mendserp CLI entry point — what `npx mendserp …` runs (v1.1).
// Zero dependencies; each subcommand delegates to the same scripts the
// skills/agents use, inheriting stdio and propagating the exit code.
//
//   npx mendserp audit <url|file|dir> [--crawl] [--ci] [--sarif f] …
//   npx mendserp fix <file|dir> [--base URL] [--write]     (dry-run default)
//   npx mendserp drift baseline.json current.json
//   npx mendserp intel <graph|content|images|all|fix-plan|compare|search> …
//   npx mendserp mcp                                       (MCP stdio server)
//   npx mendserp benchmark [--proof] [--json]
//   npx mendserp <url|file|dir> …                          (shorthand: audit)
import { spawn } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const COMMANDS = {
  audit: 'scripts/audit.mjs',
  fix: 'scripts/fix.mjs',
  drift: 'scripts/drift.mjs',
  intel: 'scripts/intel.mjs',
  indexnow: 'scripts/indexnow.mjs',
  mcp: 'scripts/mcp.mjs',
  benchmark: 'scripts/benchmark.mjs',
  compare: 'scripts/compare.mjs',
  serve: 'scripts/serve.mjs',
  'phase-b': 'scripts/phase-b.mjs',
  proof: 'scripts/benchmark.mjs', // alias: proof suite (adds --proof below)
};

const version = () => {
  try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version; }
  catch { return 'unknown'; }
};
const HELP = `Mendserp ${version()} — SEO audit that fixes itself. Zero dependencies, no API keys.

Usage:
  mendserp audit <url|file|dir> [options]   Audit a page, site folder, or live site (--crawl)
  mendserp https://example.com             URL-only zero-input auto audit (default, v2)
  mendserp <file|dir> [options]            Shorthand for audit (--no-auto = single page)
  mendserp fix <file|dir> [--base URL]      Safe fix plan (dry-run; --write applies)
  mendserp drift baseline.json current.json What got fixed / regressed, with proof
  mendserp intel <command> <target>         Graph/content/images, logs/ai-bots/citability/cwv/extract/monitor,
                                            migration/not-found/a11y/security/local/ecommerce/llms/prompts/plugins/client-report/byok
  mendserp compare <you> <competitor>       Competitor comparison + prioritized fix list (public data only)
  mendserp serve [--port 8787]              API mode: POST /v2/audits, POST /v2/compare (SSRF-guarded)
  mendserp phase-b <cmd> …                  Vault/watchlist/share-card/snapshot-diff/tasks/portal/monthly (v2.2)
  mendserp mcp                              MCP server on stdio (tools: audit, fix-plan, drift, crawl, intel)
  mendserp benchmark [--proof] [--json]     Throughput + deterministic proof suite
  mendserp indexnow <url> --key YOUR_KEY    Notify Bing/Yandex-family engines (dry-run default)

Audit options include: --crawl --ci --baseline f --fail-under N --json --logs access.log --citability --cwv
  --depth --client-report client.html --lang bn|es|hi|pt|fr|de
  --out report.md --html report.html --csv report.csv --pdf report.pdf --security-consent --compare <url> --sarif report.sarif
  --pr-comment comment.md --config mendserp.config.json --intel --render
Full reference: docs/COMMANDS.md · MCP: docs/MCP.md · Action: docs/GITHUB-ACTION.md
A score is a checklist result, not a ranking guarantee.`;

const args = process.argv.slice(2);
const [first, ...rest] = args;
if (!first || first === '--help' || first === '-h' || first === 'help') {
  console.log(HELP);
  process.exit(first ? 0 : 2);
}
if (first === '--version' || first === '-v' || first === 'version') {
  console.log(`mendserp ${version()}`);
  process.exit(0);
}
let script, scriptArgs;
if (COMMANDS[first]) {
  script = COMMANDS[first];
  scriptArgs = first === 'proof' ? ['--proof', ...rest] : rest;
} else if (/^https?:\/\//.test(first) || first.startsWith('.') || first.startsWith('/') || first.endsWith('.html') || existsSync(first)) {
  script = COMMANDS.audit; // shorthand: mendserp ./dist --base https://…
  scriptArgs = args;
} else {
  console.error(`Unknown command: ${first}\n\n${HELP}`);
  process.exit(2);
}
const child = spawn(process.execPath, [join(root, script), ...scriptArgs], { stdio: 'inherit' });
child.on('error', e => { console.error(`mendserp: ${e.message}`); process.exit(1); });
child.on('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
