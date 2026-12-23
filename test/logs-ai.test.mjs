// Mendserp v1.2 Logs+AI tests: log formats, bots, crawl waste, orphan/
// uncrawled, UA spoof, citability, AI-bot analytics, CWV lab scoring +
// assets + PSI parsing (no key, no network), custom extraction, monitoring
// payloads (secrets never embedded; send only when env configured).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPage } from '../scripts/lib/intel.mjs';
import { parseLogLine, parseLogs, classifyUa, analyzeLogs, analyzeAiBots,
  knownUrlsFrom, analyzeCitability, citabilityPage, parseHtmlTree,
  querySelectorAll, nodeText, extractCustom, extractionCsv, parseRuleFlag,
  scoreCwv, rateMetric, analyzeAssets, buildCwvResult, parsePsiResponse,
  fetchPsi, tbtFromLongTasks, evaluateMonitor, buildAlertPayloads,
  sendAlerts, generateMonitorPlan, redactSecret } from '../scripts/lib/logs-ai.mjs';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const fixture = name => readFile(join(root, 'test/fixtures/logs', name), 'utf8');
const assertIssues = r => {
  for (const i of r.issues) {
    assert.ok(i.problem && i.why && i.solution && i.steps.length && i.verify, i.id);
    assert.equal(i.proof.page, i.page);
    assert.ok(i.proof.observed && i.proof.exactChange, i.id);
  }
};

test('v1.2 logs: Apache/Nginx combined, Cloudflare + Vercel JSON parse', async () => {
  const apache = parseLogs(await fixture('apache.log'));
  assert.equal(apache.formats.combined, 13);
  assert.equal(apache.skipped, 1);
  const g = apache.entries[0];
  assert.equal(g.bot.name, 'Googlebot');
  assert.equal(g.path, '/');
  assert.equal(g.time, '2026-12-23T04:00:01.000Z'); // +0600 converted
  const cf = parseLogs(await fixture('cloudflare.jsonl'));
  assert.equal(cf.formats.cloudflare, 2);
  assert.equal(cf.entries[1].bot.name, 'ClaudeBot');
  assert.equal(cf.entries[0].host, 'example.com');
  const vc = parseLogs(await fixture('vercel.jsonl'));
  assert.equal(vc.formats.vercel, 2);
  assert.equal(vc.entries[0].bot.name, 'Bingbot');
  assert.equal(vc.entries[1].status, 404);
  // Generic nginx JSON + garbage line.
  const generic = parseLogLine('{"remote_addr":"1.2.3.4","request":"GET /a HTTP/1.1","status":200,"body_bytes_sent":10,"http_user_agent":"GPTBot"}');
  assert.equal(generic.bot.name, 'GPTBot');
  assert.equal(parseLogLine('not a log'), null);
  assert.equal(classifyUa('Mozilla/5.0 Chrome/120').isBot, false);
  assert.equal(classifyUa('OAI-SearchBot/1.0').purpose, 'ai-search');
  assert.equal(classifyUa('GPTBot/1.2').purpose, 'ai-training');
  assert.equal(classifyUa('ChatGPT-User/1.0').purpose, 'ai-user');
});

test('v1.2 logs: crawl waste, uncrawled vs sitemap, orphans, spoof warning', async () => {
  const { entries, skipped, formats } = parseLogs(await fixture('apache.log'));
  const known = knownUrlsFrom(await fixture('sitemap.xml'));
  assert.equal(known.length, 4);
  const r = analyzeLogs(entries, { knownUrls: known, skipped, formats });
  assert.equal(r.localOnly, true);
  assert.equal(r.waste.error404, 1);
  assert.equal(r.waste.redirect, 1);
  assert.equal(r.waste.junkParams, 1);
  assert.ok(r.summary.crawlWastePct > 0);
  assert.deepEqual(r.uncrawled, ['/never-crawled']);
  assert.ok(r.orphanCrawled.includes('/secret-orphan'));
  assert.ok(r.suspects.length >= 1);
  assert.ok(r.suspects.some(s => s.reasons.join(' ').includes('Googlebot')));
  for (const id of ['crawl-waste-404', 'crawl-waste-redirect', 'uncrawled-pages',
    'orphan-crawled', 'ua-spoof-suspect'])
    assert.ok(r.issues.some(i => i.id === id), id);
  assertIssues(r);
  // Known URLs also from crawl JSON and plain lists.
  assert.deepEqual(knownUrlsFrom('{"pages":[{"url":"https://example.com/a"}]}'),
    ['https://example.com/a']);
  assert.deepEqual(knownUrlsFrom('https://example.com/a\n/guide\n'),
    ['https://example.com/a', '/guide']);
});

test('v1.2 ai-bots: log hits x robots blocked/allowed, purpose split', async () => {
  const { entries } = parseLogs(await fixture('apache.log'));
  const r = analyzeAiBots(entries, { robotsTxt: await fixture('robots.txt') });
  const gpt = r.aiBots.find(b => b.name === 'GPTBot');
  assert.equal(gpt.hits, 1);
  assert.match(gpt.robots, /blocked/);
  assert.ok(r.issues.some(i => i.id === 'ai-bot-ignores-robots'));
  const oai = r.aiBots.find(b => b.name === 'OAI-SearchBot');
  assert.equal(oai.robots, 'allowed');
  assert.equal(r.summary.aiTrainingHits, 1);
  assert.equal(r.summary.aiSearchHits, 2);
  assertIssues(r);
  const noRobots = analyzeAiBots(entries, {});
  assert.ok(noRobots.issues.some(i => i.id === 'ai-bots-no-robots'));
});

const citePage = (url, body, head = '') => {
  const html = `<!DOCTYPE html><html lang="en"><head><title>${url} guide</title>` +
    `<meta name="description" content="A clear summary of ${url} for readers and AI assistants alike.">${head}</head>` +
    `<body>${body}</body></html>`;
  const pg = extractPage(html, url); pg.html = html; return pg;
};

test('v1.2 citability: weighted score, exact fixes, robots/llms gaps', () => {
  const good = citePage('https://example.com/mendserp',
    `<h1>Mendserp</h1><p>Mendserp is an open source SEO audit tool that fixes deterministic problems inside any AI coding agent, scoring 31 checks in under 2 seconds for site owners.</p>` +
    `<h2>What is Mendserp?</h2><p>Mendserp is a zero dependency toolkit used by 1000 users across 40 countries, according to its release notes.</p>` +
    `<h2>How does Mendserp work?</h2><ol><li>Audit the page</li><li>Apply safe fixes</li><li>Verify with drift</li></ol>` +
    `<p>Details follow the <a href="https://schema.org">Schema.org</a> vocabulary and Google documentation.</p>` +
    `<p>More explanation paragraph with enough words to count as a real chunk of content for readers.</p>`,
    '<meta name="author" content="Manjorul Islam Rifat">' +
    '<meta property="article:modified_time" content="2026-12-20">' +
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Mendserp"}</script>');
  const scored = citabilityPage(good, { html: good.html });
  assert.ok(scored.score >= 85, JSON.stringify(scored.checks));
  const bad = citePage('https://example.com/thin', '<h1>Stuff</h1><p>Welcome to our page.</p>');
  const r = analyzeCitability([good, bad], {
    robotsTxt: 'User-agent: OAI-SearchBot\nDisallow: /\n', llmsTxt: '' });
  assert.ok(r.pages[0].score > r.pages[1].score);
  assert.ok(r.issues.some(i => i.id === 'citability-direct-answer' && i.page.endsWith('/thin')));
  assert.ok(r.issues.some(i => i.id === 'citability-robots-blocked'));
  assert.ok(r.issues.some(i => i.id === 'citability-llms-missing'));
  assert.match(r.summary.note, /not a citation guarantee/);
  assertIssues(r);
});

test('v1.2 extract: CSS subset, regex, CSV/JSON rows, clear errors', () => {
  const html = `<html><body><main id="content"><h1 class="title big">Price Guide</h1>` +
    `<ul class="items"><li data-sku="A1">Widget $25</li><li data-sku="B2">Gadget $40</li></ul>` +
    `<a class="buy" href="/buy/a">Buy A</a></main><footer><h1>Footer</h1></footer></body></html>`;
  const tree = parseHtmlTree(html);
  assert.equal(nodeText(querySelectorAll(tree, 'main > h1.title')[0]), 'Price Guide');
  assert.equal(querySelectorAll(tree, 'li[data-sku]').length, 2);
  assert.equal(querySelectorAll(tree, '[data-sku="B2"]').length, 1);
  assert.equal(querySelectorAll(tree, 'h1, a.buy').length, 3);
  assert.throws(() => querySelectorAll(tree, 'li:nth-child(1)'), /Unsupported CSS/);
  const pg = { url: '/guide', html };
  const r = extractCustom([pg], [
    parseRuleFlag('heading=css:main h1'),
    parseRuleFlag('skus=css:li@data-sku'),
    parseRuleFlag('prices=regex:/\\$(\\d+)/'),
    { name: 'buy', type: 'css', selector: 'a.buy', attr: 'href' },
    { name: 'missing', type: 'css', selector: '.nope' },
  ]);
  assert.deepEqual(r.rows[0].heading, ['Price Guide']);
  assert.deepEqual(r.rows[0].skus, ['A1', 'B2']);
  assert.deepEqual(r.rows[0].prices, ['25', '40']);
  assert.deepEqual(r.rows[0].buy, ['/buy/a']);
  assert.ok(r.issues.some(i => i.id === 'extract-no-match'));
  assert.match(extractionCsv(r), /"page","heading","skus","prices","buy","missing"/);
  assert.match(extractionCsv(r), /A1 \| B2/);
  assertIssues(r);
});

test('v1.2 cwv: scoring, TBT, assets cache/compression/image, PSI field vs lab', async () => {
  assert.equal(rateMetric('lcpMs', 2000), 'good');
  assert.equal(rateMetric('cls', 0.3), 'poor');
  assert.equal(tbtFromLongTasks([{ start: 0, duration: 500 }, { start: 1000, duration: 150 }], 500), 100);
  const scored = scoreCwv({ lcpMs: 1800, cls: 0.05, tbtMs: 120 });
  assert.ok(scored.score >= 90);
  assert.ok(scoreCwv({ lcpMs: 6000, cls: 0.4, tbtMs: 900 }).score < 40);
  const assets = analyzeAssets({
    html: '<html><head><script src="/a.js"></script></head><body><img src="/hero.png"></body></html>',
    pageUrl: 'https://example.com/',
    resources: [
      { url: 'https://example.com/app.js', type: 'script', transferBytes: 300000, headers: {} },
      { url: 'https://example.com/hero.png', type: 'image', transferBytes: 900000, headers: { 'cache-control': 'public' } },
    ] });
  for (const id of ['asset-no-compression', 'asset-weak-cache', 'asset-big-image',
    'asset-legacy-image-format', 'asset-render-blocking'])
    assert.ok(assets.issues.some(i => i.id === id), id);
  // PSI: synthetic response, no key and no network in tests.
  const psi = parsePsiResponse({
    loadingExperience: { id: 'https://example.com/', metrics: {
      LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2100 },
      CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 8 },
      INTERACTION_TO_NEXT_PAINT: { percentile: 160 } } },
    lighthouseResult: { categories: { performance: { score: 0.92 } }, audits: {
      'largest-contentful-paint': { numericValue: 1900 },
      'cumulative-layout-shift': { numericValue: 0.04 },
      'total-blocking-time': { numericValue: 110 } } } });
  assert.equal(psi.field.lcpMs, 2100);
  assert.equal(psi.field.cls, 0.08);
  assert.equal(psi.lab.performanceScore, 92);
  await assert.rejects(fetchPsi('https://example.com/', {}), /BYOK/);
  const result = buildCwvResult({ url: 'https://example.com/',
    lab: { lcpMs: 5200, cls: 0.02, tbtMs: 90, fcpMs: 900, lcpElement: 'img#hero' },
    assets, psi });
  assert.ok(result.issues.some(i => i.id === 'cwv-lcpMs'));
  assert.match(JSON.stringify(result.tables), /FIELD \(28-day real users\)/);
  assert.match(JSON.stringify(result.tables), /LAB metrics/);
  assertIssues(result);
  const noChrome = buildCwvResult({ url: '/x.html', chromeError: 'no Chrome/Chromium found' });
  assert.ok(noChrome.issues.some(i => i.id === 'cwv-no-chrome'));
});

test('v1.2 monitor: drift alert, payloads hide secrets, send only if env', async () => {
  const baseline = { score: 92, pages: [{ url: '/', checks: [
    { id: 'title', pass: true }, { id: 'indexable', pass: true, severity: 'critical' }] }] };
  const current = { score: 70, pages: [{ url: '/', checks: [
    { id: 'title', pass: false, evidence: 'title missing' },
    { id: 'indexable', pass: false, severity: 'critical', evidence: 'noindex' }] }] };
  const m = evaluateMonitor(baseline, current, { maxDrop: 5, failUnder: 80 });
  assert.equal(m.alert, true);
  assert.equal(m.regressions.length, 2);
  assert.equal(m.newCritical.length, 1);
  assertIssues(m);
  const ok = evaluateMonitor(baseline, baseline, {});
  assert.equal(ok.alert, false);
  const payloads = buildAlertPayloads(m, { target: 'https://example.com', env: {} });
  assert.equal(payloads.configured.webhook, false);
  assert.match(payloads.telegram.chat_id, /MENDSERP_TELEGRAM_CHAT_ID/);
  assert.ok(!JSON.stringify(payloads).includes('bot123'));
  // No env -> nothing sent, even on alert.
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push([url, opts]); return { ok: true, status: 200 }; };
  const none = await sendAlerts(m, { env: {}, fetchImpl });
  assert.equal(calls.length, 0);
  assert.ok(none.results.every(r => r.status === 'not-configured'));
  // Env configured + alert -> sends; secret used in request, never in results.
  const env = { MENDSERP_WEBHOOK_URL: 'https://hooks.example.com/verysecretpath123456789',
    MENDSERP_TELEGRAM_BOT_TOKEN: '123456:SECRETTOKENVALUE1234567890',
    MENDSERP_TELEGRAM_CHAT_ID: '4242' };
  const sent = await sendAlerts(m, { env, fetchImpl });
  assert.equal(calls.length, 2);
  assert.ok(sent.results.filter(r => r.status === 'sent').length === 2);
  assert.ok(!JSON.stringify(sent.results).includes('SECRETTOKEN'));
  assert.ok(!JSON.stringify(sent.payloads).includes('SECRETTOKEN'));
  // Configured but no alert -> skipped.
  const skipped = await sendAlerts(ok, { env, fetchImpl });
  assert.ok(skipped.results.some(r => r.status === 'skipped-no-alert'));
  assert.match(redactSecret('https://x.test/bot123456:ABCDEFGHIJKLMNOPQRSTUV/send'), /REDACTED/);
  const plan = generateMonitorPlan({ target: 'https://example.com' });
  assert.match(plan.files[0].content, /crontab/);
  assert.match(plan.files[1].content, /secrets\.MENDSERP_WEBHOOK_URL/);
  assert.ok(!plan.files[1].content.includes('SECRETTOKEN'));
});

test('v1.2 CLI: intel logs/citability/extract/monitor + audit --logs --citability', async () => {
  const logs = await run(process.execPath,
    ['scripts/intel.mjs', 'logs', 'test/fixtures/logs/apache.log',
     '--sitemap', 'test/fixtures/logs/sitemap.xml', '--robots', 'test/fixtures/logs/robots.txt', '--json'],
    { cwd: root });
  const parsed = JSON.parse(logs.stdout);
  assert.equal(parsed.kind, 'logs');
  assert.ok(parsed.parts.logs.uncrawled.includes('/never-crawled'));
  assert.ok(parsed.parts['ai-bots'].aiBots.some(b => b.name === 'GPTBot'));
  const extract = await run(process.execPath,
    ['scripts/intel.mjs', 'extract', 'test/fixtures/good-site', '--rule', 'title=css:title', '--json'],
    { cwd: root });
  assert.match(JSON.parse(extract.stdout).rows[0].title[0], /Demo Bakery/);
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-monitor-'));
  const base = join(dir, 'base.json'), cur = join(dir, 'cur.json');
  await writeFile(base, JSON.stringify({ score: 90, pages: [{ url: '/', checks: [{ id: 'title', pass: true }] }] }));
  await writeFile(cur, JSON.stringify({ score: 60, pages: [{ url: '/', checks: [{ id: 'title', pass: false }] }] }));
  await assert.rejects(run(process.execPath,
    ['scripts/intel.mjs', 'monitor', base, cur, '--ci', '--payload-out', join(dir, 'payloads')],
    { cwd: root }), e => e.code === 1 && /Mendserp alert/.test(e.stdout));
  const eml = await readFile(join(dir, 'payloads', 'alert.eml'), 'utf8');
  assert.match(eml, /Subject: Mendserp alert/);
  const audit = await run(process.execPath,
    ['scripts/audit.mjs', 'test/fixtures/good-site', '--base', 'https://example.com',
     '--logs', 'test/fixtures/logs/apache.log', '--sitemap', 'test/fixtures/logs/sitemap.xml',
     '--citability', '--json'], { cwd: root });
  const auditJson = JSON.parse(audit.stdout);
  assert.equal(auditJson.logsAi.kind, 'logs-ai');
  assert.ok(auditJson.logsAi.parts.logs);
  assert.ok(auditJson.logsAi.parts.citability.pages[0].score >= 0);
});
