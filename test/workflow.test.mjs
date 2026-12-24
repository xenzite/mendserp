// v1.1 Workflow tests: MCP server, GitHub Action outputs (SARIF/PR
// comment), npm bin entry, mendserp.config.json, golden proof suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, cp, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { auditHtml, auditSite, cleanJsonReport } from '../scripts/lib/seo.mjs';
import { validateConfig, matchGlob, loadConfig, applyConfigToChecks, scoreOf } from '../scripts/lib/config.mjs';
import { renderSarif, validateSarif, renderPrComment, PR_COMMENT_MARKER } from '../scripts/lib/workflow.mjs';
import { handleMcpMessage, MCP_TOOLS } from '../scripts/lib/mcp.mjs';
import { runProofSuite, renderProofReport } from '../scripts/lib/proof.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, { input = null, cwd = root } = {}) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, args, { cwd });
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { err += d; });
  child.on('error', reject);
  child.on('close', code => resolve({ code, out, err }));
  if (input != null) child.stdin.end(input); else child.stdin.end();
});

test('v1.1 config: glob matching', () => {
  assert.equal(matchGlob('drafts/**', 'drafts/post.html'), true);
  assert.equal(matchGlob('drafts/**', 'drafts'), true);
  assert.equal(matchGlob('drafts/**', 'blog/post.html'), false);
  assert.equal(matchGlob('**/*.draft.html', 'a/b/x.draft.html'), true);
  assert.equal(matchGlob('*.draft.html', 'a/b/x.draft.html'), true);
  assert.equal(matchGlob('blog/*.html', 'blog/a/b.html'), false);
  assert.equal(matchGlob('/admin/**', 'admin/users.html'), true);
  assert.equal(matchGlob('legal/**', 'legal.html'), false);
});

test('v1.1 config: validation is strict and readable', () => {
  const ok = validateConfig({
    ignore: ['drafts/**'],
    suppress: [{ check: 'llms-txt', reason: 'decided against it' }],
    weights: { title: 12 },
    customChecks: [{ id: 'privacy-link', description: 'link privacy', type: 'require-text', pattern: '/privacy' }],
  });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.config.customChecks[0].weight, 3);
  for (const [raw, needle] of [
    [{ nope: 1 }, 'unknown key'],
    [{ suppress: [{ check: 'llms-txt' }] }, 'needs a "reason"'],
    [{ weights: { title: 99 } }, '0 to 20'],
    [{ customChecks: [{ id: 'Bad Id', description: 'x', type: 'require-text', pattern: 'y' }] }, 'lowercase'],
    [{ customChecks: [{ id: 'x', description: 'x', type: 'wat', pattern: 'y' }] }, '"type" must be'],
    [{ customChecks: [{ id: 'x', description: 'x', type: 'require-text', regex: '(' }] }, 'invalid regex'],
    [{ customChecks: [{ id: 'x', description: 'x', type: 'min-words' }] }, 'numeric "value"'],
  ]) {
    const { config, errors } = validateConfig(raw);
    assert.equal(config, null);
    assert.ok(errors.join(' ').includes(needle), `${needle} in ${errors}`);
  }
});

test('v1.1 config: weights, suppressions and custom checks change the score honestly', () => {
  const html = '<html lang="en"><head><title>A decent fixture title</title></head><body><h1>Hi</h1><a href="/privacy">Privacy</a></body></html>';
  const { config } = validateConfig({
    suppress: [{ check: 'llms-txt', reason: 'not for this site' }],
    weights: { title: 20 },
    customChecks: [
      { id: 'privacy-link', description: 'Every page links privacy', type: 'require-text', pattern: '/privacy' },
      { id: 'no-lorem', description: 'No placeholder copy', type: 'forbid-text', pattern: 'lorem ipsum' },
      { id: 'og-image-meta', description: 'og:image set', type: 'require-meta', pattern: 'og:image' },
    ],
  });
  const r = auditHtml(html, { config });
  const byId = Object.fromEntries(r.checks.map(c => [c.id, c]));
  assert.equal(byId.title.weight, 20);
  assert.equal(byId.title.defaultWeight, 8);
  assert.equal(byId['llms-txt'].status, 'suppressed');
  assert.equal(byId['llms-txt'].originalStatus, 'fail');
  assert.equal(byId['llms-txt'].suppressedReason, 'not for this site');
  assert.equal(byId['privacy-link'].status, 'pass');
  assert.equal(byId['no-lorem'].status, 'pass');
  assert.equal(byId['og-image-meta'].status, 'fail');
  assert.equal(byId['og-image-meta'].custom, true);
  // Suppressed checks leave the denominator; top fixes never list them.
  assert.equal(r.score, scoreOf(r.checks));
  assert.ok(!r.topFixes.some(c => c.id === 'llms-txt'));
  const clean = cleanJsonReport(r, 'page');
  assert.equal(clean.summary.suppressed, 1);
  assert.equal(clean.checks.find(c => c.id === 'llms-txt').suppressedReason, 'not for this site');
  assert.throws(() => applyConfigToChecks(r.checks, {
    ignore: [], suppress: [], weights: {},
    customChecks: [{ id: 'title', description: 'clash', type: 'require-text', pattern: 'x', weight: 1, path: null }],
  }, { html, parsed: r.parsed }), /collides/);
});

test('v1.1 config: auditSite honours ignore paths; loadConfig discovers and rejects bad files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-config-'));
  await cp(join(root, 'test/fixtures/good-site'), dir, { recursive: true });
  await cp(join(root, 'test/fixtures/bad-site/index.html'), join(dir, 'draft.html'));
  await writeFile(join(dir, 'mendserp.config.json'), JSON.stringify({ ignore: ['draft.html'] }));
  const { config, path } = await loadConfig({ targetDir: dir });
  assert.ok(path.endsWith('mendserp.config.json'));
  const r = await auditSite(dir, { base: 'https://example.com', config });
  assert.equal(r.pageCount, 1);
  assert.deepEqual(r.ignoredPages, ['draft.html']);
  assert.equal(r.score, 100);
  await writeFile(join(dir, 'mendserp.config.json'), '{broken json');
  await assert.rejects(() => loadConfig({ targetDir: dir }), /invalid JSON/);
  const none = await loadConfig({ targetDir: join(dir, 'missing'), cwd: join(dir, 'missing') });
  assert.equal(none.config, null);
});

test('v1.1 SARIF: valid shape, rules, locations, suppressions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-sarif-'));
  await cp(join(root, 'test/fixtures/bad-site'), dir, { recursive: true });
  const { config } = validateConfig({ suppress: [{ check: 'llms-txt', reason: 'accepted' }] });
  const result = await auditSite(dir, { config });
  const sarif = renderSarif(result, dir);
  assert.deepEqual(validateSarif(sarif), []);
  const run0 = sarif.runs[0];
  assert.equal(run0.tool.driver.name, 'Mendserp');
  assert.equal(run0.tool.driver.version, '2.0.2');
  assert.ok(run0.results.length > 5);
  assert.ok(run0.results.every(r => r.locations[0].physicalLocation.artifactLocation.uri));
  const suppressed = run0.results.find(r => r.ruleId === 'llms-txt');
  assert.equal(suppressed.suppressions[0].kind, 'external');
  assert.equal(suppressed.suppressions[0].justification, 'accepted');
  assert.ok(!run0.results.some(r => r.ruleId === 'indexable')); // passing checks are not results
  assert.ok(validateSarif({ version: '1.0', runs: [] }).length >= 2);
});

test('v1.1 PR comment: marker, score bar, gate verdict, top fixes', async () => {
  const result = await auditSite(join(root, 'test/fixtures/bad-site'), {});
  const md = renderPrComment(result, 'bad-site', {
    gate: { ok: false, reasons: ['score 12 is below --fail-under 80'], scoreDelta: -5, regressions: [{ page: 'index.html', check: 'title', before: { observed: '"Hi"' }, after: { observed: 'missing' } }] },
  });
  assert.ok(md.startsWith(PR_COMMENT_MARKER));
  assert.match(md, /Score: \d+\/100/);
  assert.match(md, /CI gate failed/);
  assert.match(md, /Issues — Problem → Why → Exact Solution/);
  assert.match(md, /Regressions vs baseline/);
  assert.match(md, /not a ranking guarantee/);
});

test('v1.1 MCP: initialize, tools/list, ping, unknown method/tool', async () => {
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(init.result.serverInfo.name, 'mendserp');
  assert.equal(init.result.serverInfo.version, '2.0.2');
  assert.ok(init.result.capabilities.tools);
  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map(t => t.name), ['auto', 'audit', 'fix-plan', 'drift', 'crawl', 'intel']);
  for (const t of MCP_TOOLS) assert.equal(t.inputSchema.type, 'object');
  assert.deepEqual((await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'ping' })).result, {});
  assert.equal(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal((await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'nope' })).error.code, -32601);
  const badTool = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.equal(badTool.error.code, -32602);
});

test('v1.1 MCP tools: audit, fix-plan dry-run, drift, intel, error surface', async () => {
  const call = async (name, args) =>
    (await handleMcpMessage({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })).result;
  const audit = await call('audit', { target: join(root, 'test/fixtures/good-site'), base: 'https://example.com' });
  assert.equal(audit.isError, false);
  assert.equal(audit.structuredContent.score, 100);
  const plan = await call('fix-plan', { target: join(root, 'test/fixtures/bad-site'), base: 'https://example.com' });
  assert.equal(plan.isError, false);
  assert.equal(plan.structuredContent.dryRun, true);
  assert.match(plan.structuredContent.plan, /Dry run/);
  const writeAttempt = await call('fix-plan', { target: join(root, 'test/fixtures/bad-site'), write: true });
  assert.equal(writeAttempt.isError, true);
  assert.match(writeAttempt.content[0].text, /dry-run only/);
  const before = audit.structuredContent;
  const drift = await call('drift', { baseline: before, current: before });
  assert.equal(drift.structuredContent.delta, 0);
  const intel = await call('intel', { target: join(root, 'test/fixtures/multi-site'), mode: 'graph' });
  assert.equal(intel.isError, false);
  assert.ok(intel.structuredContent.title || intel.structuredContent.issues);
  const missing = await call('audit', {});
  assert.equal(missing.isError, true);
});

test('v1.1 MCP stdio handshake via stdin (spawned server)', async () => {
  const input = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'audit', arguments: { target: 'test/fixtures/good-site', base: 'https://example.com' } } },
  ].map(m => JSON.stringify(m)).join('\n') + '\nnot json\n';
  const { code, out } = await run(['scripts/mcp.mjs'], { input });
  assert.equal(code, 0);
  const msgs = out.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(msgs[0].result.serverInfo.name, 'mendserp');
  assert.deepEqual(msgs[1].result.tools.map(t => t.name), ['auto', 'audit', 'fix-plan', 'drift', 'crawl', 'intel']);
  assert.equal(msgs[2].result.structuredContent.score, 100);
  assert.equal(msgs[3].error.code, -32700); // malformed line, server survived
});

test('v1.1 npm bin: version, help, shorthand audit, unknown command', async () => {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '2.0.2');
  assert.equal(pkg.bin.mendserp, 'bin/mendserp.mjs');
  assert.ok(pkg.files.includes('bin/') && pkg.files.includes('action.yml'));
  assert.equal(pkg.dependencies, undefined); // zero dependencies stay zero
  await access(join(root, pkg.bin.mendserp));
  const version = await run(['bin/mendserp.mjs', '--version']);
  assert.match(version.out, /mendserp 2\.0\.2/);
  const help = await run(['bin/mendserp.mjs', '--help']);
  assert.match(help.out, /mendserp mcp/);
  const shorthand = await run(['bin/mendserp.mjs', 'test/fixtures/good-site', '--base', 'https://example.com', '--ci']);
  assert.equal(shorthand.code, 0);
  assert.equal(JSON.parse(shorthand.out).score, 100);
  const unknown = await run(['bin/mendserp.mjs', 'frobnicate']);
  assert.equal(unknown.code, 2);
});

test('v1.1 GitHub Action: composite structure, inputs, example workflow', async () => {
  const action = await readFile(join(root, 'action.yml'), 'utf8');
  assert.match(action, /using: composite/);
  for (const input of ['target', 'base-url', 'fail-under', 'baseline', 'config', 'crawl', 'sarif-file', 'upload-sarif', 'pr-comment'])
    assert.ok(action.includes(`  ${input}:`), `input ${input}`);
  assert.match(action, /--sarif/);
  assert.match(action, /--pr-comment/);
  assert.match(action, /mendserp-pr-comment/); // marker search for update-in-place
  assert.match(action, /upload-sarif@v3/);
  assert.match(action, /outputs:/);
  const example = await readFile(join(root, 'examples/github-action.yml'), 'utf8');
  assert.match(example, /uses: xenzite\/mendserp@/);
  assert.match(example, /security-events: write/);
  assert.match(example, /pull-requests: write/);
  // Dogfood workflow: present in the working tree; GitHub Apps without the
  // workflows permission cannot push .github/workflows/*, so don't fail
  // clones where the owner has not added it yet.
  try {
    const dogfood = await readFile(join(root, '.github/workflows/seo-audit.yml'), 'utf8');
    assert.match(dogfood, /uses: \.\//);
  } catch { /* owner adds it with workflow permission */ }
});

test('v1.1 CLI: --sarif + --pr-comment files, --config errors exit 2', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-cli-'));
  const sarifPath = join(dir, 'out.sarif'), commentPath = join(dir, 'comment.md');
  const ok = await run(['scripts/audit.mjs', 'test/fixtures/bad-site', '--ci', '--sarif', sarifPath, '--pr-comment', commentPath]);
  JSON.parse(ok.out); // stdout stays clean JSON
  const sarif = JSON.parse(await readFile(sarifPath, 'utf8'));
  assert.deepEqual(validateSarif(sarif), []);
  assert.match(await readFile(commentPath, 'utf8'), /Mendserp SEO audit/);
  const badConfig = join(dir, 'bad.json');
  await writeFile(badConfig, JSON.stringify({ suppress: [{ check: 'title' }] }));
  const bad = await run(['scripts/audit.mjs', 'test/fixtures/good-site', '--config', badConfig]);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /needs a "reason"/);
});

test('v1.1 proof suite: golden fixtures stable, zero false positives', async () => {
  const proof = await runProofSuite({ root, runs: 3 });
  assert.equal(proof.ok, true, renderProofReport(proof));
  assert.equal(proof.summary.fixtureCount, 6);
  assert.deepEqual(proof.fixtures.map(f => f.name), ['next', 'astro', 'wordpress', 'spa', 'ecommerce', 'local']);
  assert.equal(proof.summary.falsePositives, 0);
  assert.equal(proof.summary.falseNegatives, 0);
  assert.equal(proof.summary.stableFixtures, 6);
  assert.ok(proof.summary.pagesPerSecond > 0);
  const cli = await run(['scripts/benchmark.mjs', '--proof']);
  assert.equal(cli.code, 0);
  assert.match(cli.out, /PROOF: PASS/);
  const cliJson = await run(['scripts/benchmark.mjs', '--proof', '--json', '--runs', '2']);
  assert.equal(JSON.parse(cliJson.out).ok, true);
});
