#!/usr/bin/env node
// Mendserp v1.0 Graph+Fix CLI — internal-link graph + visual map, content
// intelligence, image depth, competitor compare, Search Console/Bing CSV
// priorities, and framework-aware fix plans. Dry-run by default: fix-plan
// only writes suggested files with --write, never overwrites, never merges.
//
//   node scripts/intel.mjs graph     <dir|file.html> [--base URL] [--map map.html]
//   node scripts/intel.mjs content   <dir|file.html>
//   node scripts/intel.mjs images    <dir|file.html>
//   node scripts/intel.mjs all       <dir> [--framework next|astro|wordpress|shopify|hugo|static]
//   node scripts/intel.mjs fix-plan  <dir> [--framework X] [--redirects pairs.csv] [--write]
//   node scripts/intel.mjs compare   you.json competitor.json [--label-a You] [--label-b Rival]
//   node scripts/intel.mjs search    gsc-or-bing.csv [--previous older.csv]
// v1.2 Logs+AI:
//   node scripts/intel.mjs logs      access.log [--sitemap sitemap.xml|crawl.json] [--robots robots.txt]
//   node scripts/intel.mjs ai-bots   access.log [--robots robots.txt] [--base URL]
//   node scripts/intel.mjs citability <dir|file.html> [--base URL]
//   node scripts/intel.mjs cwv       <url|file.html> [--chrome path] [--psi] [--psi-strategy mobile|desktop]
//   node scripts/intel.mjs extract   <dir|file.html> --rule name=css:h1 [--rule price=regex:/\\$(\\d+)/] [--rules rules.json]
//   node scripts/intel.mjs monitor   baseline.json current.json [--max-drop 5] [--fail-under 80] [--send] [--payload-out dir] [--ci]
//   node scripts/intel.mjs monitor-plan <url> [--schedule "0 6 * * *"] [--write]
// Common: --json --out report.md --html report.html --csv report.csv
// Logs are read locally and never uploaded. PSI/alert secrets come from env
// only (MENDSERP_PSI_KEY, MENDSERP_WEBHOOK_URL, MENDSERP_TELEGRAM_*,
// MENDSERP_EMAIL_WEBHOOK_URL, MENDSERP_ALERT_EMAIL) and are never printed.
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { buildLinkGraph, renderGraphHtml, analyzeContent,
  analyzeImages, compareCrawls, parseSearchCsv, analyzeSearch,
  parseRedirectCsv, frameworkFixPlan, combineIntel,
  renderIntelMarkdown, renderIntelHtml, renderIntelCsv } from './lib/intel.mjs';
import { loadPages, detectForDir, FRAMEWORKS } from './lib/load-pages.mjs';
import { parseLogs, analyzeLogs, analyzeAiBots, knownUrlsFrom, analyzeCitability,
  extractCustom, extractionCsv, parseRuleFlag, measureCwvChrome, analyzeAssets,
  buildCwvResult, fetchPsi, evaluateMonitor, buildAlertPayloads, sendAlerts,
  generateMonitorPlan } from './lib/logs-ai.mjs';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--base', '--out', '--html', '--csv', '--map', '--framework',
  '--redirects', '--previous', '--label-a', '--label-b', '--sitemap', '--known',
  '--robots', '--chrome', '--psi-strategy', '--rule', '--rules', '--max-drop',
  '--fail-under', '--max-regressions', '--payload-out', '--schedule', '--target',
  '--settle-ms', '--cpu-throttle'];
const flagVals = name => args.flatMap((a, i) => a === name ? [args[i + 1]] : []);
const flagVal = name => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : null; };
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const [command, ...targets] = positional;
const COMMANDS = ['graph', 'content', 'images', 'all', 'fix-plan', 'compare', 'search',
  'logs', 'ai-bots', 'citability', 'cwv', 'extract', 'monitor', 'monitor-plan'];
if (!COMMANDS.includes(command) || !targets.length) {
  console.error('Usage: node scripts/intel.mjs <graph|content|images|all|fix-plan|compare|search|logs|ai-bots|citability|cwv|extract|monitor|monitor-plan> <target> [target2] ' +
    '[--base https://example.com] [--framework next|astro|wordpress|shopify|hugo|static] [--redirects pairs.csv] ' +
    '[--previous older.csv] [--map link-map.html] [--sitemap sitemap.xml] [--robots robots.txt] [--chrome path] [--psi] ' +
    '[--rule name=css:h1] [--rules rules.json] [--max-drop 5] [--fail-under 80] [--send] [--payload-out dir] [--ci] ' +
    '[--json] [--out report.md] [--html report.html] [--csv report.csv] [--write]');
  process.exit(2);
}
const base = flagVal('--base')?.replace(/\/$/, '') || null;

let result, targetLabel = targets.join(' vs ');
if (command === 'compare') {
  if (targets.length < 2) { console.error('compare needs two audit JSON files: node scripts/intel.mjs compare you.json competitor.json'); process.exit(2); }
  const readJson = async f => {
    try { return JSON.parse(await readFile(f, 'utf8')); }
    catch (e) { console.error(`compare: cannot read ${f} (${e.message}). Create one with: node scripts/audit.mjs <site> --crawl --json > crawl.json`); process.exit(2); }
  };
  result = compareCrawls(await readJson(targets[0]), await readJson(targets[1]),
    { labelA: flagVal('--label-a') || 'You', labelB: flagVal('--label-b') || 'Competitor' });
} else if (command === 'search') {
  const parsed = parseSearchCsv(await readFile(targets[0], 'utf8'));
  if (!parsed.rows.length) {
    console.error(`search: no data rows recognized in ${targets[0]}. Export Queries/Pages from Google Search Console or Search Keywords from Bing Webmaster Tools as CSV.`);
    process.exit(2);
  }
  let previous = null;
  if (flagVal('--previous')) previous = parseSearchCsv(await readFile(flagVal('--previous'), 'utf8')).rows;
  result = analyzeSearch(parsed.rows, { previous, source: parsed.source });
} else if (command === 'logs' || command === 'ai-bots') {
  const parsed = parseLogs(await readFile(targets[0], 'utf8'));
  if (!parsed.entries.length)
    console.error(`logs: 0 lines parsed (${parsed.skipped} skipped). Expected Apache/Nginx combined, Cloudflare Logpush JSON, or Vercel JSON lines.`);
  const robotsTxt = flagVal('--robots') ? await readFile(flagVal('--robots'), 'utf8') : null;
  if (command === 'ai-bots') {
    result = analyzeAiBots(parsed.entries, { robotsTxt, base: base || 'https://example.com' });
  } else {
    let knownUrls = [];
    for (const f of [flagVal('--sitemap'), flagVal('--known')].filter(Boolean))
      knownUrls = knownUrls.concat(knownUrlsFrom(await readFile(f, 'utf8')));
    result = analyzeLogs(parsed.entries, { knownUrls, skipped: parsed.skipped, formats: parsed.formats });
    if (robotsTxt != null) {
      const ai = analyzeAiBots(parsed.entries, { robotsTxt, base: base || 'https://example.com' });
      result = combineIntel([result, ai]);
      result.kind = 'logs'; result.title = 'Server logs + AI bots (#10 + #23, local only)';
    }
  }
} else if (command === 'citability' || command === 'extract') {
  const { dir, pages } = await loadPages(targets[0], { base });
  if (!pages.length) { console.error(`No .html pages found in ${targets[0]}`); process.exit(2); }
  const htmlByUrl = {};
  for (const pg of pages) { pg.html = await readFile(pg.file, 'utf8'); htmlByUrl[pg.url] = pg.html; }
  if (command === 'extract') {
    let rules = flagVals('--rule').map(parseRuleFlag);
    if (flagVal('--rules')) rules = rules.concat(JSON.parse(await readFile(flagVal('--rules'), 'utf8')));
    try { result = extractCustom(pages, rules); }
    catch (e) { console.error(`extract: ${e.message}`); process.exit(2); }
    for (const pg of pages) delete pg.html;
  } else {
    let robotsTxt = null, llmsTxt = null;
    try { robotsTxt = await readFile(join(dir, 'robots.txt'), 'utf8'); } catch { /* none */ }
    try { llmsTxt = await readFile(join(dir, 'llms.txt'), 'utf8'); } catch { /* missing = checked */ }
    result = analyzeCitability(pages, { htmlByUrl, robotsTxt, llmsTxt });
    for (const pg of pages) delete pg.html;
  }
} else if (command === 'cwv') {
  const target = targets[0];
  const measured = await measureCwvChrome(target, { chromePath: flagVal('--chrome'),
    settleMs: Math.max(0, +flagVal('--settle-ms') || 3000),
    cpuThrottle: Math.max(1, +flagVal('--cpu-throttle') || 4) });
  let assets = null;
  if (measured.available) assets = analyzeAssets({ html: measured.html, resources: measured.resources, pageUrl: target });
  else if (!/^https?:\/\//.test(target)) {
    try { assets = analyzeAssets({ html: await readFile(target, 'utf8'), resources: [], pageUrl: target }); } catch { /* no file */ }
  }
  let psi = null;
  if (args.includes('--psi')) {
    if (!/^https?:\/\//.test(target)) { console.error('--psi needs a public https URL (PageSpeed Insights cannot see local files)'); process.exit(2); }
    try {
      psi = await fetchPsi(target, { apiKey: process.env.MENDSERP_PSI_KEY || process.env.PAGESPEED_API_KEY,
        strategy: flagVal('--psi-strategy') || 'mobile' });
    } catch (e) { console.error(`cwv: ${e.message}`); process.exit(2); }
  }
  result = buildCwvResult({ url: target, lab: measured.available ? measured.lab : null,
    assets, psi, chromeError: measured.available ? null : (measured.error || 'no Chrome') });
} else if (command === 'monitor') {
  if (targets.length < 2) { console.error('monitor needs baseline.json current.json (create with: node scripts/audit.mjs <site> --ci > baseline.json)'); process.exit(2); }
  const readJson = async f => { try { return JSON.parse(await readFile(f, 'utf8')); }
    catch (e) { console.error(`monitor: cannot read ${f} (${e.message})`); process.exit(2); } };
  result = evaluateMonitor(await readJson(targets[0]), await readJson(targets[1]), {
    maxDrop: flagVal('--max-drop') != null ? +flagVal('--max-drop') : 5,
    failUnder: flagVal('--fail-under') != null ? +flagVal('--fail-under') : null,
    maxRegressions: flagVal('--max-regressions') != null ? +flagVal('--max-regressions') : 1 });
  const payloads = buildAlertPayloads(result, { target: flagVal('--target') || '', env: process.env });
  result.payloads = { webhook: payloads.webhook, telegram: payloads.telegram,
    email: payloads.email, configured: payloads.configured };
  if (flagVal('--payload-out')) {
    const outDir = flagVal('--payload-out');
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, 'webhook.json'), JSON.stringify(payloads.webhook, null, 2) + '\n');
    await writeFile(join(outDir, 'telegram.json'), JSON.stringify(payloads.telegram, null, 2) + '\n');
    await writeFile(join(outDir, 'email.json'), JSON.stringify(payloads.email, null, 2) + '\n');
    await writeFile(join(outDir, 'alert.eml'), payloads.eml);
    console.error(`Alert payloads written to ${outDir}/ (secrets are env placeholders, never values)`);
  }
  if (args.includes('--send')) {
    const sent = await sendAlerts(result, { target: flagVal('--target') || '' });
    result.sendResults = sent.results;
    for (const r of sent.results) console.error(`alert ${r.channel}: ${r.status} — ${r.detail}`);
  }
} else if (command === 'monitor-plan') {
  result = generateMonitorPlan({ target: targets[0],
    schedule: flagVal('--schedule') || '0 6 * * *',
    failUnder: flagVal('--fail-under') != null ? +flagVal('--fail-under') : 80,
    maxDrop: flagVal('--max-drop') != null ? +flagVal('--max-drop') : 5 });
  if (args.includes('--write')) {
    for (const f of result.files) {
      try { await stat(f.path); console.error(`SKIP (already exists, never overwritten): ${f.path}`); }
      catch { await mkdir(dirname(f.path), { recursive: true });
        await writeFile(f.path, f.content, { flag: 'wx' }); console.error(`Created ${f.path}`); }
    }
  } else console.error('Dry run — nothing written. Re-run with --write to create the plan files (existing files are never overwritten).');
} else {
  const forcedFramework = flagVal('--framework');
  if (forcedFramework && !FRAMEWORKS.includes(forcedFramework)) {
    console.error(`--framework must be next|astro|wordpress|shopify|hugo|static, got: ${forcedFramework}`);
    process.exit(2);
  }
  const { dir, pages, fileInfo, truncated } = await loadPages(targets[0], { base });
  if (!pages.length) { console.error(`No .html pages found in ${targets[0]}`); process.exit(2); }
  if (truncated) console.error('Note: capped at 500 pages for intelligence analysis.');
  const graph = buildLinkGraph(pages);
  if (command === 'graph') result = graph;
  else if (command === 'content') result = analyzeContent(pages);
  else if (command === 'images') result = analyzeImages(pages, { fileInfo });
  else {
    const framework = await detectForDir(dir, pages, forcedFramework);
    let redirects = [];
    if (flagVal('--redirects')) redirects = parseRedirectCsv(await readFile(flagVal('--redirects'), 'utf8'));
    const plan = frameworkFixPlan(pages, { framework, base, redirects, graph });
    if (command === 'fix-plan') result = plan;
    else result = combineIntel([graph, analyzeContent(pages),
      analyzeImages(pages, { fileInfo }), plan]);
    // Dry-run diff for planned files; --write creates them under
    // mendserp-fixes/ and never overwrites an existing file.
    const write = args.includes('--write');
    const lines = [];
    for (const f of plan.files) {
      const dest = join(dir, f.path);
      let exists = false;
      try { await stat(dest); exists = true; } catch { /* new */ }
      if (exists) { lines.push(`SKIP (already exists, never overwritten): ${f.path}`); continue; }
      if (write) {
        await mkdir(dirname(dest), { recursive: true });
        await writeFile(dest, f.content, { flag: 'wx' });
        lines.push(`Created ${f.path} — ${f.why}`);
      } else {
        lines.push(`${f.path} — ${f.why}\n  - (file missing before)\n` +
          f.content.trimEnd().split('\n').slice(0, 40).map(l => '  + ' + l).join('\n') +
          (f.content.split('\n').length > 40 ? '\n  + … (full content in JSON report)' : ''));
      }
    }
    result.fixPlanFiles = lines;
    if (!args.includes('--json'))
      console.error((write ? 'Wrote suggested files (review before use; nothing merged):\n'
        : 'Dry run — nothing written. Planned files:\n') + lines.join('\n') +
        (write ? '' : '\nRe-run with --write to create them under mendserp-fixes/.'));
  }
  if (flagVal('--map')) {
    await writeFile(flagVal('--map'), renderGraphHtml(graph));
    console.error(`Link map written to ${flagVal('--map')}`);
  }
}

if (flagVal('--csv')) await writeFile(flagVal('--csv'),
  result.kind === 'extract' ? extractionCsv(result) : renderIntelCsv(result));
if (flagVal('--html')) await writeFile(flagVal('--html'), renderIntelHtml(result, targetLabel));
if (args.includes('--json')) {
  console.log(JSON.stringify({ target: targetLabel, ...result }, null, 2));
} else {
  const report = renderIntelMarkdown(result, targetLabel);
  if (flagVal('--out')) {
    await writeFile(flagVal('--out'), report);
    console.log(`${result.title}: health ${result.health}% — report written to ${flagVal('--out')}`);
  } else console.log(report);
}

if (command === 'monitor' && args.includes('--ci') && result.alert) process.exitCode = 1;
