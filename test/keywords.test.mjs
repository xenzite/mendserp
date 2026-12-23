// Mendserp v1.4 content + keyword suggestions tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPage } from '../scripts/lib/intel.mjs';
import { analyzeKeywordSuggestions, intentOf } from '../scripts/lib/keywords.mjs';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const mk = (url, title, body) => extractPage(
  `<!DOCTYPE html><html lang="en"><head><title>${title}</title>` +
  `<meta name="description" content="${title} — a realistic description that is long enough to count as real copy here."></head>` +
  `<body>${body}</body></html>`, url);
const filler = (topic, n = 40) => Array.from({ length: n },
  (_, i) => `${topic} detail${i % 9} quality freshness flavour texture`).join(' ');

test('v1.4 intent classification', () => {
  assert.equal(intentOf('buy leather wallet price'), 'transactional');
  assert.equal(intentOf('best seo tool vs alternative'), 'commercial');
  assert.equal(intentOf('how to fix thin content'), 'informational');
  assert.equal(intentOf('fresh bread'), 'topical');
});

test('v1.4 keywords: suggestions, per-page problems, content plan, no invented volume', () => {
  const home = mk('/', 'Fresh Bread in Dhaka — Demo Bakery',
    `<h1>Fresh bread daily</h1><p>${filler('bread')}</p>` +
    `<h2>What makes fresh bread good?</h2><p>${filler('loaf')}</p>` +
    `<a href="/cakes">custom birthday cakes</a>`);
  const cakes = mk('/cakes', 'Custom Birthday Cakes — Demo Bakery',
    `<h1>Custom birthday cakes</h1><p>Small page about cakes.</p><a href="/">fresh bread</a>`);
  const r = analyzeKeywordSuggestions([home, cakes]);
  assert.equal(r.kind, 'keywords');
  assert.ok(r.suggestions.some(s => s.keyword === 'fresh bread' && s.priority >= 50));
  assert.ok(r.suggestions.every(s => s.demand.includes('not measured') && s.searchData === null));
  assert.ok(!JSON.stringify(r).match(/"volume"\s*:|"difficulty"\s*:|searchVolume/i));
  assert.match(r.disclaimer, /No search-volume/);
  const cakeRow = r.pages.find(p => p.url === '/cakes');
  assert.equal(cakeRow.primaryKeyword, 'custom birthday cakes');
  assert.ok(cakeRow.problems.some(p => p.includes('thin content')));
  assert.match(cakeRow.nextContentAction, /Expand this page/);
  assert.ok(r.contentIdeas.some(i => i.type === 'expand-existing'));
  assert.ok(r.tables.length >= 3);
});

test('v1.4 keywords: cannibalization + real GSC data merged, untargeted query flagged', () => {
  const a = mk('/a', 'Seo Audit Tool Guide', `<h1>Seo audit tool</h1><p>${filler('audit')}</p>`);
  const b = mk('/b', 'Seo Audit Tool Tips', `<h1>Seo audit tool</h1><p>${filler('audit')}</p>`);
  const r = analyzeKeywordSuggestions([a, b], {
    searchSource: 'google-search-console',
    searchRows: [
      { query: 'seo audit tool', impressions: 900, clicks: 20, position: 6, page: '/a' },
      { query: 'free website checker', impressions: 1500, clicks: 10, position: 9, page: '/a' },
    ] });
  assert.ok(r.cannibalization.some(c => c.keyword === 'seo audit tool'));
  const sug = r.suggestions.find(s => s.keyword === 'seo audit tool');
  assert.equal(sug.searchData.impressions, 900);
  assert.match(sug.demand, /measured \(your export\)/);
  assert.ok(r.untargetedQueries.some(q => q.query === 'free website checker' && q.strikingDistance));
  assert.ok(r.issues.some(i => i.id === 'untargeted-query'));
  assert.ok(r.contentIdeas.some(i => i.type === 'search-demand'));
});

test('v1.4 CLI: intel keywords + audit --keywords (+ --search csv)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-kw-'));
  await mkdir(join(dir, 'site'));
  await writeFile(join(dir, 'site', 'index.html'),
    `<!DOCTYPE html><html lang="en"><head><title>Fresh Bread in Dhaka</title>` +
    `<meta name="description" content="Fresh bread baked daily in Dhaka with real ingredients and honest prices for everyone."></head>` +
    `<body><h1>Fresh bread daily</h1><p>${filler('bread', 80)}</p></body></html>`);
  await writeFile(join(dir, 'gsc.csv'),
    'Top queries,Clicks,Impressions,CTR,Position\nfresh bread,12,800,1.5%,7\nsourdough delivery dhaka,3,600,0.5%,11\n');
  const { stdout } = await run('node',
    ['scripts/intel.mjs', 'keywords', join(dir, 'site'), '--search', join(dir, 'gsc.csv'), '--json'],
    { cwd: root });
  const r = JSON.parse(stdout);
  assert.equal(r.kind, 'keywords');
  assert.ok(r.suggestions.some(s => s.keyword === 'fresh bread' && s.searchData?.impressions === 800));
  assert.ok(r.untargetedQueries.some(q => q.query === 'sourdough delivery dhaka'));
  const audit = await run('node',
    ['scripts/audit.mjs', join(dir, 'site'), '--keywords', '--search', join(dir, 'gsc.csv')],
    { cwd: root });
  assert.match(audit.stdout, /Content \+ keyword suggestions/);
  assert.match(audit.stdout, /Content plan/);
  assert.match(audit.stdout, /NOT search volume/);
});
