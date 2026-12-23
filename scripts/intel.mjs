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
// Common: --json --out report.md --html report.html --csv report.csv
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { buildLinkGraph, renderGraphHtml, analyzeContent,
  analyzeImages, compareCrawls, parseSearchCsv, analyzeSearch,
  parseRedirectCsv, frameworkFixPlan, combineIntel,
  renderIntelMarkdown, renderIntelHtml, renderIntelCsv } from './lib/intel.mjs';
import { loadPages, detectForDir, FRAMEWORKS } from './lib/load-pages.mjs';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--base', '--out', '--html', '--csv', '--map', '--framework',
  '--redirects', '--previous', '--label-a', '--label-b'];
const flagVal = name => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : null; };
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const [command, ...targets] = positional;
const COMMANDS = ['graph', 'content', 'images', 'all', 'fix-plan', 'compare', 'search'];
if (!COMMANDS.includes(command) || !targets.length) {
  console.error('Usage: node scripts/intel.mjs <graph|content|images|all|fix-plan|compare|search> <target> [target2] ' +
    '[--base https://example.com] [--framework next|astro|wordpress|shopify|hugo|static] [--redirects pairs.csv] ' +
    '[--previous older.csv] [--map link-map.html] [--json] [--out report.md] [--html report.html] [--csv report.csv] [--write]');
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

if (flagVal('--csv')) await writeFile(flagVal('--csv'), renderIntelCsv(result));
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
