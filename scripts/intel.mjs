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
// v1.4 Content + keyword suggestions (evidence from your own pages; no
// invented search volume — demand only from your own GSC/Bing export):
//   node scripts/intel.mjs keywords  <dir|file.html> [--search gsc.csv]
// v1.2 Logs+AI:
//   node scripts/intel.mjs logs      access.log [--sitemap sitemap.xml|crawl.json] [--robots robots.txt]
//   node scripts/intel.mjs ai-bots   access.log [--robots robots.txt] [--base URL]
//   node scripts/intel.mjs citability <dir|file.html> [--base URL]
//   node scripts/intel.mjs cwv       <url|file.html> [--chrome path] [--psi] [--psi-strategy mobile|desktop]
//   node scripts/intel.mjs extract   <dir|file.html> --rule name=css:h1 [--rule price=regex:/\\$(\\d+)/] [--rules rules.json]
//   node scripts/intel.mjs monitor   baseline.json current.json [--max-drop 5] [--fail-under 80] [--send] [--payload-out dir] [--ci]
//   node scripts/intel.mjs monitor-plan <url> [--schedule "0 6 * * *"] [--write]
// v1.3 Depth+Distribution:
//   node scripts/intel.mjs migration old-urls.txt new-urls.txt [--redirects map.csv] [--verify --base https://new] [--map-out redirects.csv]
//   node scripts/intel.mjs not-found broken.csv|access.log|crawl.json --known-urls live.txt [--map-out redirects.csv]
//   node scripts/intel.mjs a11y <dir>            static-HTML accessibility depth
//   node scripts/intel.mjs security <url|headers.txt|dir>
//   node scripts/intel.mjs local|ecommerce <dir> NAP/schema/faceted/pagination depth
//   node scripts/intel.mjs llms <dir> [--write]  generate+validate llms.txt (honest limits)
//   node scripts/intel.mjs prompts --brand X --domain example.com [--provider openai] [--live]  BYOK sample, dry-run default
//   node scripts/intel.mjs plugins <dir>         community checks from mendserp.config.json
//   node scripts/intel.mjs client-report audit.json --client Name [--logo url] --html client.html
//   node scripts/intel.mjs byok <commoncrawl|openpagerank|dataforseo|rank> <domain> [--keyword x] [--live]
// Common: --json --out report.md --html report.html --csv report.csv --lang bn|es|hi|pt|fr|de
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
import { analyzeMigration, analyze404Monitor, analyzeAccessibility,
  analyzeSecurityHeaders, analyzeSecurityConfigFiles, fetchSecurityHeaders,
  analyzeLocalEcommerce, generateLlmsTxt, validateLlmsTxt, parseUrlList,
  parseHeadersText, verifyRedirects } from './lib/depth.mjs';
import { runPromptSpotCheck, loadPlugins, runPluginChecks, renderClientReport,
  renderClientMarkdown, runByokProvider, PROMPT_PROVIDERS, BYOK_PROVIDERS } from './lib/distribution.mjs';
import { redirectFiles } from './lib/intel.mjs';
import { loadConfig } from './lib/config.mjs';
import { analyzeKeywordSuggestions } from './lib/keywords.mjs';
import { analyzeFunctionRegistry, analyzeTemplates, analyzeHistory, renderDashboard, parseBacklinks, analyzeBacklinks, parseRanks, analyzeRanks, clusterKeywords, contentBrief, topicalMap, competitorContentGap, parseCitations, analyzeCitations, promptLibrary, parseAnalytics, analyzeAnalytics, analyzeReviews, analyzeFeed, generateFiles, robotsTest, analyzeSuite, roadmap, analyzeAllSuite } from './lib/suite.mjs';
import { localizedIntelSummary, normalizeLang, SUPPORTED_LANGS } from './lib/i18n.mjs';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--base', '--out', '--html', '--csv', '--map', '--framework',
  '--redirects', '--previous', '--label-a', '--label-b', '--sitemap', '--known',
  '--robots', '--chrome', '--psi-strategy', '--rule', '--rules', '--max-drop',
  '--fail-under', '--max-regressions', '--payload-out', '--schedule', '--target',
  '--settle-ms', '--cpu-throttle', '--lang', '--map-out', '--map-format', '--brand',
  '--domain', '--prompt', '--prompts', '--provider', '--model', '--keyword',
  '--client', '--logo', '--prepared-by', '--config', '--known-urls', '--topic', '--search', '--previous-import', '--competitor-import', '--competitor-dir', '--serp', '--location', '--competitors', '--owner', '--site-name', '--locales', '--agent', '--robots-file'];
const flagVals = name => args.flatMap((a, i) => a === name ? [args[i + 1]] : []);
const flagVal = name => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : null; };
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const [command, ...targets] = positional;
const COMMANDS = ['graph', 'content', 'images', 'all', 'fix-plan', 'compare', 'search', 'keywords',
  'logs', 'ai-bots', 'citability', 'cwv', 'extract', 'monitor', 'monitor-plan',
  'migration', 'not-found', 'a11y', 'security', 'local', 'ecommerce', 'llms',
  'llms-validate', 'prompts', 'plugins', 'client-report', 'byok',
  'functions','suite','templates','topical-map','clusters','brief','content-gap','generate','roadmap',
  'backlinks','ranks','citations','analytics','reviews','feed','history','dashboard','prompt-library','robots-test'];
if (!COMMANDS.includes(command) || (!targets.length && !['prompts','functions','prompt-library'].includes(command))) {
  console.error('Usage: node scripts/intel.mjs <graph|content|images|all|fix-plan|compare|search|keywords|logs|ai-bots|citability|cwv|extract|monitor|monitor-plan|migration|not-found|a11y|security|local|ecommerce|llms|llms-validate|prompts|plugins|client-report|byok> <target> [target2] ' +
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

} else if (command === 'migration' || command === 'not-found') {
  // #18 migration old vs new / #21 404 monitor. Inputs: URL lists
  // (txt/csv/sitemap/JSON), a redirect map CSV, and for not-found a
  // server log or crawl JSON. --map-out writes the redirect map CSV;
  // --map-format netlify|apache|nginx|next|wordpress picks a format.
  const readList = async f => parseUrlList(await readFile(f, 'utf8'));
  let redirects = [];
  if (flagVal('--redirects')) redirects = parseRedirectCsv(await readFile(flagVal('--redirects'), 'utf8'));
  if (command === 'migration') {
    if (targets.length < 2) { console.error('migration needs old and new URL lists: node scripts/intel.mjs migration old.txt new.txt [--redirects map.csv] [--verify --base https://new-domain]'); process.exit(2); }
    const oldUrls = await readList(targets[0]);
    const newUrls = await readList(targets[1]);
    let verify = null;
    if (args.includes('--verify')) {
      if (!base) { console.error('--verify needs --base https://your-new-domain (old URLs are fetched there)'); process.exit(2); }
      verify = await verifyRedirects(oldUrls, base, { allowPrivate: args.includes('--allow-private') });
    }
    result = analyzeMigration({ oldUrls, newUrls, redirects, verify });
  } else {
    const raw = await readFile(targets[0], 'utf8');
    let broken;
    if (/\.log(\.|$)/i.test(targets[0]) || /^\S+ \S+ \S+ \[/m.test(raw)) {
      const parsed = parseLogs(raw);
      const byUrl = new Map();
      for (const e of parsed.entries) {
        if (e.status !== 404 && e.status !== 410) continue;
        const cur = byUrl.get(e.url) || { url: e.url, status: e.status, hits: 0, referrer: e.referrer || null };
        cur.hits++; if (!cur.referrer && e.referrer) cur.referrer = e.referrer;
        byUrl.set(e.url, cur);
      }
      broken = [...byUrl.values()];
      if (!broken.length) console.error('not-found: no 404/410 entries in that log sample');
    } else {
      broken = parseUrlList(raw).filter(u => u.status == null || u.status >= 400);
    }
    if (!flagVal('--known-urls')) { console.error('not-found needs --known-urls live.txt (sitemap.xml, URL list, or crawl JSON of live pages)'); process.exit(2); }
    const liveUrls = await readList(flagVal('--known-urls'));
    result = analyze404Monitor({ broken, liveUrls, redirects });
  }
  if (flagVal('--map-out')) {
    const format = flagVal('--map-format') || 'csv';
    let content;
    if (format === 'csv') {
      content = 'from,to,status,confidence,reason\n' + result.redirectMap
        .map(r => [r.from, r.to, r.status, r.confidence, `"${String(r.reason).replace(/"/g, '""')}"`].join(',')).join('\n') + '\n';
    } else {
      const files = redirectFiles(result.redirectMap);
      const pick = files.find(f => f.path.includes(format));
      if (!pick) { console.error(`--map-format must be csv|netlify|apache|nginx|next|wordpress`); process.exit(2); }
      content = pick.content;
    }
    await writeFile(flagVal('--map-out'), content);
    console.error(`Redirect map (${result.redirectMap.length} rule(s), ${format}) written to ${flagVal('--map-out')} — review suggestions before shipping`);
  }
} else if (['a11y', 'local', 'ecommerce', 'llms', 'plugins'].includes(command)) {
  const { dir, pages } = await loadPages(targets[0], { base });
  if (!pages.length) { console.error(`No .html pages found in ${targets[0]}`); process.exit(2); }
  for (const pg of pages) pg.html = await readFile(pg.file, 'utf8');
  if (command === 'a11y') result = analyzeAccessibility(pages);
  else if (command === 'local' || command === 'ecommerce')
    result = analyzeLocalEcommerce(pages, { mode: command });
  else if (command === 'plugins') {
    let config = null, configPath = null;
    try { ({ config, path: configPath } = await loadConfig({ explicit: flagVal('--config'), targetDir: dir })); }
    catch (e) { console.error(e.message); process.exit(2); }
    const paths = config?.plugins || [];
    if (!paths.length) {
      console.error('No plugins configured. Add "plugins": ["./my-checks.mjs"] to mendserp.config.json — see docs/PLUGINS.md and examples/example-plugin.mjs');
      process.exit(2);
    }
    const { plugins, errors } = await loadPlugins(paths, { baseDir: config.configDir || dir });
    if (errors.length) { for (const e of errors) console.error(e); process.exit(2); }
    console.error(`Loaded ${plugins.length} plugin(s) from ${configPath} — local code, runs with your permissions`);
    result = await runPluginChecks(plugins, pages);
  } else { // llms: validate existing, generate preview; --write creates
    let existing = null;
    try { existing = await readFile(join(dir, 'llms.txt'), 'utf8'); } catch { /* none */ }
    const generated = generateLlmsTxt(pages, { base });
    if (existing != null && !args.includes('--generate')) {
      result = validateLlmsTxt(existing, { knownUrls: pages.map(pg => pg.url) });
      result.summary['existing file'] = join(dir, 'llms.txt');
    } else {
      result = validateLlmsTxt(generated, { knownUrls: pages.map(pg => pg.url) });
      result.title = 'llms.txt generated from your pages + validated (#25)';
      result.generated = generated;
      console.error('Generated llms.txt preview (from your real titles/descriptions):\n' + generated);
    }
    if (args.includes('--write')) {
      const dest = existing != null ? join(dir, 'mendserp-fixes', 'llms.txt') : join(dir, 'llms.txt');
      await mkdir(dirname(dest), { recursive: true });
      try {
        await writeFile(dest, generated, { flag: 'wx' });
        console.error(`Created ${dest}${existing != null ? ' (existing llms.txt never overwritten — review and replace manually)' : ''}`);
      } catch { console.error(`SKIP (already exists, never overwritten): ${dest}`); }
    } else if (existing == null) {
      console.error('Dry run — nothing written. Re-run with --write to create llms.txt.');
    }
  }
  for (const pg of pages) delete pg.html;
} else if (command === 'llms-validate') {
  const text = await readFile(targets[0], 'utf8');
  let knownUrls = null;
  if (flagVal('--known-urls')) knownUrls = parseUrlList(await readFile(flagVal('--known-urls'), 'utf8'));
  result = validateLlmsTxt(text, { knownUrls });
} else if (command === 'security') {
  const target = targets[0];
  if (/^https?:\/\//i.test(target)) {
    try { result = await fetchSecurityHeaders(target, { allowPrivate: args.includes('--allow-private') }); }
    catch (e) { console.error(`security: ${e.message}`); process.exit(2); }
  } else {
    const st = await stat(target).catch(() => null);
    if (st?.isDirectory()) {
      const files = {};
      for (const name of ['_headers', 'vercel.json', '.htaccess', 'nginx.conf', 'netlify.toml']) {
        try { files[name] = await readFile(join(target, name), 'utf8'); } catch { /* absent */ }
      }
      result = analyzeSecurityConfigFiles(files);
    } else {
      const parsed = parseHeadersText(await readFile(target, 'utf8'));
      result = analyzeSecurityHeaders({ url: flagVal('--target') || parsed.url || '(headers file)',
        headers: parsed.headers, status: parsed.status });
    }
  }
} else if (command === 'prompts' || command === 'byok') {
  // BYOK: keys from env only, dry-run default, --live explicit.
  try {
    if (command === 'prompts') {
      const brand = flagVal('--brand');
      const domain = flagVal('--domain') || targets[0];
      if (!brand || !domain) { console.error('prompts needs --brand "Your Brand" --domain example.com [--provider ' + Object.keys(PROMPT_PROVIDERS).join('|') + '] [--prompt "…"] [--prompts file.txt] [--live]'); process.exit(2); }
      let prompts = flagVals('--prompt');
      if (flagVal('--prompts'))
        prompts = prompts.concat((await readFile(flagVal('--prompts'), 'utf8')).split(/\r?\n/).map(l => l.trim()).filter(Boolean));
      result = await runPromptSpotCheck({ brand, domain, prompts,
        provider: flagVal('--provider') || 'openai', model: flagVal('--model'),
        dryRun: !args.includes('--live') });
      targetLabel = `${brand} (${domain})`;
    } else {
      const provider = targets[0], domain = targets[1] || flagVal('--domain');
      if (!BYOK_PROVIDERS[provider] || !domain) {
        console.error('byok needs a provider and domain: node scripts/intel.mjs byok <' +
          Object.keys(BYOK_PROVIDERS).join('|') + '> example.com [--keyword "…"] [--live]');
        process.exit(2);
      }
      result = await runByokProvider(provider, { domain, keywords: flagVals('--keyword'),
        dryRun: !args.includes('--live') });
      targetLabel = domain;
    }
  } catch (e) { console.error(`${command}: ${e.message}`); process.exit(2); }
} else if (command === 'client-report') {
  let audit;
  try { audit = JSON.parse(await readFile(targets[0], 'utf8')); }
  catch (e) { console.error(`client-report: cannot read ${targets[0]} (${e.message}). Create one with: node scripts/audit.mjs <site> --json > audit.json`); process.exit(2); }
  if (typeof audit.score !== 'number') { console.error('client-report needs a full audit JSON (audit --json), not --ci output'); process.exit(2); }
  let reportCfg = {};
  try {
    const { config } = await loadConfig({ explicit: flagVal('--config'), targetDir: null });
    reportCfg = config?.report || {};
  } catch (e) { console.error(e.message); process.exit(2); }
  const opts = { target: audit.target || targets[0],
    client: flagVal('--client') || reportCfg.client || null,
    logo: flagVal('--logo') || reportCfg.logo || null,
    preparedBy: flagVal('--prepared-by') || reportCfg.preparedBy || null,
    footer: reportCfg.footer || null };
  if (flagVal('--html')) {
    await writeFile(flagVal('--html'), renderClientReport(audit, opts));
    console.error(`Client report (print/PDF-ready) written to ${flagVal('--html')}`);
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify({ client: opts.client, score: audit.score,
      jobs: renderClientMarkdown(audit, opts).split('\n').filter(l => l.startsWith('| JOB')).length }, null, 2));
  } else if (flagVal('--out')) {
    await writeFile(flagVal('--out'), renderClientMarkdown(audit, opts));
    console.log(`Client report summary written to ${flagVal('--out')}`);
  } else if (!flagVal('--html')) {
    console.log(renderClientMarkdown(audit, opts));
  } else {
    console.log(`Score ${audit.score}/100 — client report written to ${flagVal('--html')} (open it and Print → Save as PDF)`);
  }
  process.exit(0);

} else if (command === 'functions') {
  result = analyzeFunctionRegistry();
} else if (command === 'prompt-library') {
  result = promptLibrary({ brand: flagVal('--brand') || 'your brand', topic: flagVal('--topic') || targets[0] || 'your topic',
    location: flagVal('--location') || '', competitors: (flagVal('--competitors') || '').split(',').map(x=>x.trim()).filter(Boolean) });
} else if (['backlinks','ranks','citations','analytics','reviews','feed'].includes(command)) {
  const text = await readFile(targets[0], 'utf8');
  if (command === 'backlinks') {
    const prev = flagVal('--previous-import') ? parseBacklinks(await readFile(flagVal('--previous-import'),'utf8')) : null;
    const comp = flagVal('--competitor-import') ? parseBacklinks(await readFile(flagVal('--competitor-import'),'utf8')) : null;
    result = analyzeBacklinks(parseBacklinks(text), { previous: prev, competitor: comp, brand: flagVal('--brand') || '' });
  } else if (command === 'ranks') result = analyzeRanks(parseRanks(text));
  else if (command === 'citations') result = analyzeCitations(parseCitations(text), { brand: flagVal('--brand') || '', domain: flagVal('--domain') || '' });
  else if (command === 'analytics') result = analyzeAnalytics(parseAnalytics(text));
  else if (command === 'reviews') result = analyzeReviews(text);
  else result = analyzeFeed(text);
} else if (command === 'history' || command === 'dashboard') {
  const audits = [];
  for (const f of targets) audits.push(JSON.parse(await readFile(f,'utf8')));
  result = analyzeHistory(audits);
  if (command === 'dashboard') {
    const out = flagVal('--html') || 'mendserp-dashboard.html';
    await writeFile(out, renderDashboard(result));
    console.error(`Dashboard written to ${out} (local static HTML, no data uploaded)`);
    result.dashboardFile = out;
  }
} else if (command === 'robots-test') {
  const robots = await readFile(flagVal('--robots-file') || targets[0], 'utf8');
  result = robotsTest(robots, flagVal('--target') || targets[1] || '/', flagVal('--agent') || 'Googlebot');
} else if (['suite','templates','topical-map','clusters','brief','content-gap','generate','roadmap'].includes(command)) {
  const { dir, pages } = await loadPages(targets[0], { base });
  if (!pages.length) { console.error(`No .html pages found in ${targets[0]}`); process.exit(2); }
  for (const pg of pages) pg.html = await readFile(pg.file, 'utf8');
  const opts = { base: base || 'https://example.com', brand: flagVal('--brand') || '',
    siteName: flagVal('--site-name') || flagVal('--brand') || 'Your Site',
    locales: (flagVal('--locales') || '').split(',').map(x=>x.trim()).filter(Boolean) };
  if (command === 'suite') result = analyzeAllSuite(pages, opts);
  else if (command === 'templates') result = analyzeTemplates(pages);
  else if (command === 'topical-map') result = topicalMap(pages);
  else if (command === 'clusters') {
    let serp = null;
    if (flagVal('--serp')) { serp = {}; for (const line of (await readFile(flagVal('--serp'),'utf8')).split(/\r?\n/)) {
      const [kw, urls] = line.split('\t'); if (kw && urls) serp[kw.trim()] = urls.split(/[;,]/).map(x=>x.trim()); } }
    const kws = flagVals('--keyword').length ? flagVals('--keyword')
      : pages.flatMap(pg => [pg.title, ...pg.headings.map(h=>h.text)]).filter(Boolean);
    result = clusterKeywords(kws, { serp });
  }
  else if (command === 'brief') result = contentBrief(flagVal('--keyword') || flagVal('--topic') || 'your topic', pages);
  else if (command === 'content-gap') {
    if (!flagVal('--competitor-dir')) { console.error('content-gap needs --competitor-dir <folder of competitor pages you saved>'); process.exit(2); }
    const comp = await loadPages(flagVal('--competitor-dir'), {});
    result = competitorContentGap(pages, comp.pages);
  }
  else if (command === 'generate') {
    result = generateFiles(pages, opts);
    if (args.includes('--write')) {
      for (const f of result.files) { const dest = join(dir, f.path);
        try { await stat(dest); console.error(`SKIP (already exists, never overwritten): ${f.path}`); }
        catch { await mkdir(dirname(dest), { recursive: true }); await writeFile(dest, f.content, { flag: 'wx' }); console.error(`Created ${f.path}`); } }
    } else console.error('Dry run — nothing written. Re-run with --write to create files under mendserp-fixes/ (never overwrites).');
  }
  else { const s = analyzeSuite(pages, opts); result = roadmap(s.issues, { owner: flagVal('--owner') || '' });
    if (flagVal('--csv')) await writeFile(flagVal('--csv'), result.taskCsv); }
  for (const pg of pages) delete pg.html;
} else if (command === 'keywords') {
  const { pages } = await loadPages(targets[0], { base });
  if (!pages.length) { console.error(`No .html pages found in ${targets[0]}`); process.exit(2); }
  let searchRows = [], searchSource = null;
  if (flagVal('--search')) {
    const parsed = parseSearchCsv(await readFile(flagVal('--search'), 'utf8'));
    if (!parsed.rows.length) {
      console.error(`keywords --search: no data rows recognized in ${flagVal('--search')}. Export Queries from Google Search Console or Search Keywords from Bing Webmaster Tools as CSV.`);
      process.exit(2);
    }
    searchRows = parsed.rows; searchSource = parsed.source;
  }
  result = analyzeKeywordSuggestions(pages, { searchRows, searchSource });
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
    else { for (const pg of pages) pg.html = await readFile(pg.file, 'utf8');
      result = combineIntel([graph, analyzeContent(pages), analyzeImages(pages, { fileInfo }),
        analyzeKeywordSuggestions(pages), analyzeAllSuite(pages, { base: base || 'https://example.com' }), plan]);
      for (const pg of pages) delete pg.html; }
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
  let report = renderIntelMarkdown(result, targetLabel);
  const lang = flagVal('--lang');
  if (lang) {
    if (!normalizeLang(lang)) { console.error(`--lang must be one of: ${SUPPORTED_LANGS.join(', ')}`); process.exit(2); }
    report += localizedIntelSummary(result, lang);
  }
  if (flagVal('--out')) {
    await writeFile(flagVal('--out'), report);
    console.log(`${result.title}: health ${result.health}% — report written to ${flagVal('--out')}`);
  } else console.log(report);
}

if (command === 'monitor' && args.includes('--ci') && result.alert) process.exitCode = 1;
