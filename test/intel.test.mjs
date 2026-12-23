// Mendserp v1.0 Graph+Fix tests: link graph/map, framework fix plans,
// content intelligence, image depth, competitor compare, GSC/Bing CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPage, buildLinkGraph, renderGraphHtml, anchorQuality,
  analyzeContent, analyzeImages, parseImageSize, compareCrawls,
  parseSearchCsv, analyzeSearch, detectFramework, frameworkFiles,
  redirectFiles, parseRedirectCsv, generateSchema, validateSchemaObject,
  linkSuggestions, frameworkFixPlan, renderIntelMarkdown, renderIntelHtml,
  renderIntelCsv, combineIntel, shingles, readability } from '../scripts/lib/intel.mjs';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const page = (url, body, head = '') => extractPage(
  `<!DOCTYPE html><html lang="en"><head><title>${url} title here</title>` +
  `<meta name="description" content="Description for ${url} that is long enough to be realistic copy.">${head}</head>` +
  `<body>${body}</body></html>`, url);
const words = (n, seed = 'alpha') => Array.from({ length: n },
  (_, i) => `${seed}${i % 37} topic${i % 11}`).join(' ');

test('v1.0 graph: in/out, depth, orphan, iterative score, anchor quality', () => {
  const pages = [
    page('/', `<h1>Home</h1><a href="/guide">complete seo guide</a> <a href="/deep/a">deep page a</a>`),
    page('/guide', `<h1>Guide</h1><a href="/">home page</a> <a href="/deep/a">click here</a>`),
    page('/deep/a', `<h1>A</h1><a href="/deep/b">deep page b</a>`),
    page('/deep/b', `<h1>B</h1><a href="/deep/c">deep page c</a>`),
    page('/deep/c', `<h1>C</h1><a href="/deep/d">deep page d</a>`),
    page('/deep/d', `<h1>D</h1>no links out`),
    page('/orphan', `<h1>Orphan</h1><a href="/">back home</a>`),
  ];
  const g = buildLinkGraph(pages);
  const byId = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  assert.equal(byId['/'].depth, 0);
  assert.equal(byId['/guide'].inlinks, 1);
  assert.equal(byId['/deep/d'].depth, 4);
  assert.equal(byId['/orphan'].orphan, true);
  assert.ok(byId['/'].linkScore >= byId['/orphan'].linkScore);
  assert.equal(Math.max(...g.nodes.map(n => n.linkScore)), 100);
  assert.ok(g.issues.some(i => i.id === 'orphan-page' && i.page === '/orphan'));
  assert.ok(g.issues.some(i => i.id === 'deep-page'));
  assert.ok(g.issues.some(i => i.id === 'anchor-quality')); // "click here"
  assert.ok(g.issues.some(i => i.id === 'dead-end-page'));
  for (const i of g.issues) {
    assert.ok(i.problem && i.why && i.solution && i.steps.length && i.verify);
    assert.equal(i.proof.page, i.page);
    assert.ok(i.proof.observed && i.proof.exactChange);
  }
  assert.equal(anchorQuality('click here').label, 'generic');
  assert.equal(anchorQuality('complete seo guide').score, 100);
  const map = renderGraphHtml(g);
  assert.match(map, /<svg/);
  assert.match(map, /Unreachable|Depth 0/);
  assert.match(map, /\/orphan/);
  const md = renderIntelMarkdown(g, 'site');
  assert.match(md, /Visual summary[\s\S]*█/);
  assert.match(md, /Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify/);
  assert.match(renderIntelHtml(g), /Health: <strong>/);
  assert.match(renderIntelCsv(g), /^section,check,severity,page/);
  assert.match(renderIntelCsv(g), /orphan-page/);
});

test('v1.0 content: near-duplicate, cannibalization, thin, readability, direct answer, entities, E-E-A-T', () => {
  const body = `<h1>What is Mendserp?</h1><p>Mendserp is an open source SEO audit tool that fixes deterministic problems inside any AI coding agent for site owners.</p>` +
    `<p>${words(220, 'mendserp')}</p><p>Manjorul Islam Rifat built Mendserp Tool for Dhaka District creators. Mendserp Tool helps.</p>` +
    `<a href="/about">about the author</a> <a href="https://schema.org">Schema.org reference</a>`;
  const a = page('/a', body, '<meta name="author" content="Manjorul Islam Rifat"><meta property="article:published_time" content="2026-12-23">');
  const b = page('/b', body.replace('Mendserp is', 'Mendserp is truly'));
  const thin = page('/thin', '<h1>Thin</h1><p>Almost nothing here at all.</p>');
  // Same topic headings, different body -> cannibalization, not duplicate.
  const c1 = page('/seo-guide', `<h1>SEO guide for beginners</h1><h2>SEO basics checklist</h2><p>${words(200, 'crawl')}</p>`);
  const c2 = page('/seo-basics', `<h1>SEO guide for beginners</h1><h2>SEO basics checklist</h2><p>${words(200, 'ranking')}</p>`);
  const r = analyzeContent([a, b, thin, c1, c2]);
  assert.ok(r.nearDuplicates.some(p => p.similarity >= 35), JSON.stringify(r.nearDuplicates));
  assert.ok(r.cannibalization.length >= 1, JSON.stringify(r.cannibalization));
  assert.ok(r.issues.some(i => i.id === 'thin-content' && i.page === '/thin'));
  const rowA = r.pages.find(p => p.url === '/a');
  assert.ok(rowA.directAnswer.score >= 50);
  assert.ok(rowA.eeat.score >= 80, JSON.stringify(rowA.eeat));
  assert.ok(rowA.entities.length >= 1);
  assert.ok(readability(words(120) + '. ' + words(120) + '.'));
  assert.ok(shingles('one two three four five six').size >= 1);
});

test('v1.0 images: format, oversized, lazy, srcset, LCP preload, dimensions from headers', () => {
  // Minimal PNG header with IHDR 2400x1200.
  const png = Buffer.alloc(32);
  png.writeUInt32BE(0x89504e47, 0); png.write('PNG', 1, 'ascii');
  png.writeUInt32BE(2400, 16); png.writeUInt32BE(1200, 20);
  assert.deepEqual(parseImageSize(png), { width: 2400, height: 1200, format: 'png' });
  const gif = Buffer.from('GIF89a', 'ascii');
  const gifBuf = Buffer.concat([gif, Buffer.from([0x40, 0x01, 0xc8, 0x00])]);
  assert.deepEqual(parseImageSize(gifBuf), { width: 320, height: 200, format: 'gif' });
  assert.equal(parseImageSize(Buffer.from('<svg viewBox="0 0 800 600"></svg>')).width, 800);

  const pg = page('/', `<h1>Home</h1>
    <img src="/hero.png" alt="Hero">
    <img src="/photo.jpg">
    <img src="/ok.webp" alt="OK" width="800" height="450" loading="lazy" srcset="/ok-480.webp 480w, /ok.webp 800w" sizes="100vw">`);
  const r = analyzeImages([pg], { fileInfo: {
    '/hero.png': { bytes: 900 * 1024, intrinsic: { width: 2400, height: 1200 } },
    '/photo.jpg': { bytes: 50 * 1024, intrinsic: { width: 600, height: 400 } },
  } });
  const ids = r.issues.map(i => i.id);
  for (const id of ['image-format', 'image-oversized', 'image-dimensions',
    'image-lazy', 'image-srcset', 'image-alt', 'lcp-preload'])
    assert.ok(ids.includes(id), `missing ${id}: ${ids}`);
  const dim = r.issues.find(i => i.id === 'image-dimensions' && i.problem.includes('hero'));
  assert.match(dim.solution, /width="2400" height="1200"/);
  assert.equal(r.summary.images, 3);
  assert.ok(r.summary.modernPct >= 33);
});

test('v1.0 competitor compare: two crawls, gaps and wins', () => {
  const audit = (score, passIds, schemaTypes) => ({ target: 'x', score, site: true,
    pageCount: 10, critical: [], readiness: { Technical: score, Content: score - 5 },
    engines: { Google: score },
    pages: [{ path: '/', url: 'https://x/', score, schemaTypes,
      checks: ['title', 'canonical', 'schema', 'word-count'].map(id =>
        ({ id, status: passIds.includes(id) ? 'pass' : 'fail', weight: 5 })) }],
    siteChecks: [] });
  const r = compareCrawls(audit(60, ['title'], ['WebSite']),
    audit(85, ['title', 'canonical', 'schema', 'word-count'], ['WebSite', 'Article', 'FAQPage']),
    { labelA: 'You', labelB: 'Rival' });
  assert.equal(r.summary['You score'], 60);
  assert.ok(r.gaps.length >= 3);
  assert.ok(r.issues.some(i => i.id === 'competitor-gap'));
  assert.ok(r.issues.some(i => i.id === 'competitor-schema-gap'));
  assert.match(renderIntelMarkdown(r), /Head-to-head/);
});

test('v1.0 search CSV: GSC + Bing parse, striking distance, priority, decay', () => {
  const gsc = 'Top queries,Clicks,Impressions,CTR,Position\n' +
    '"seo tool, free",120,"5,000",2.4%,6.2\n' +
    'mendserp,300,900,33.3%,1.4\n' +
    'old query,10,2000,0.5%,14\n';
  const parsed = parseSearchCsv(gsc);
  assert.equal(parsed.source, 'google-search-console');
  assert.equal(parsed.rows[0].query, 'seo tool, free');
  assert.equal(parsed.rows[0].impressions, 5000);
  assert.ok(Math.abs(parsed.rows[0].ctr - 0.024) < 1e-9);
  const prev = parseSearchCsv('Top queries,Clicks,Impressions,CTR,Position\nold query,100,2200,4.5%,8\n').rows;
  const r = analyzeSearch(parsed.rows, { previous: prev, source: parsed.source });
  assert.equal(r.summary.strikingDistance, 2);
  assert.ok(r.rows[0].priority >= r.rows[1].priority);
  assert.ok(r.issues.some(i => i.id === 'striking-distance'));
  assert.ok(r.decay.some(d => d.name === 'old query' && d.changePct === -90));
  assert.ok(r.issues.some(i => i.id === 'content-decay'));
  const bing = parseSearchCsv('Search Keywords,Clicks,Impressions,CTR,Avg. Position\nseo audit,5,400,1.25%,9.5\n');
  assert.equal(bing.source, 'bing-webmaster');
  assert.equal(bing.rows[0].position, 9.5);
});

test('v1.0 framework fix: detect, Next/Astro/WordPress/Shopify/Hugo, redirects, schema, link suggestions', () => {
  assert.equal(detectFramework(['next.config.js', 'app/page.tsx'], null), 'next');
  assert.equal(detectFramework(['astro.config.mjs'], null), 'astro');
  assert.equal(detectFramework(['wp-config.php'], null), 'wordpress');
  assert.equal(detectFramework(['layout/theme.liquid'], null), 'shopify');
  assert.equal(detectFramework(['hugo.toml', 'content/post.md'], null), 'hugo');
  assert.equal(detectFramework(['index.html'], null), 'static');

  const pages = [page('/', '<h1>Home</h1><a href="/guide">seo guide page</a>'),
    page('/guide', '<h1>SEO Guide</h1><a href="/">home</a>'),
    page('/orphan', '<h1>Orphan Topic</h1>')];
  pages[2].description = null;
  for (const fw of ['next', 'astro', 'wordpress', 'shopify', 'hugo', 'static']) {
    const files = frameworkFiles(fw, pages, { base: 'https://example.com' });
    assert.ok(files.length >= 1, fw);
    assert.ok(files.every(f => f.path.startsWith('mendserp-fixes/')), fw);
  }
  const next = frameworkFiles('next', pages, { base: 'https://example.com' })[0].content;
  assert.match(next, /export const pageMetadata/);
  assert.match(next, /MANUAL: write a meta description/); // never invented
  const wp = frameworkFiles('wordpress', pages, { base: 'https://example.com' });
  assert.match(wp[0].content, /focus_keyphrase_MANUAL/);
  assert.match(wp[1].content, /_yoast_wpseo_title/);
  assert.match(wp[1].content, /rank_math_title/);

  const pairs = parseRedirectCsv('from,to,status\n/old,/new,301\n/gone,https://example.com/guide,302\n');
  assert.equal(pairs.length, 2);
  const rf = redirectFiles(pairs);
  assert.equal(rf.length, 5);
  assert.match(rf.find(f => f.path.includes('netlify')).content, /\/old\s+\/new\s+301/);
  assert.match(rf.find(f => f.path.includes('wordpress')).content, /\/old,\/new,301/);

  const schema = generateSchema(pages[0], { base: 'https://example.com', siteName: 'Example' });
  assert.equal(validateSchemaObject(schema).length, 0, JSON.stringify(schema));
  const bad = validateSchemaObject({ '@type': 'Article', headline: 'X' });
  assert.ok(bad.some(i => i.field === 'author'));

  const graph = buildLinkGraph(pages);
  const sugg = linkSuggestions(pages, graph);
  assert.ok(sugg.some(s => s.to === '/orphan' && s.reason === 'orphan page'));
  const plan = frameworkFixPlan(pages, { framework: 'next', base: 'https://example.com',
    redirects: pairs, graph });
  assert.ok(plan.files.some(f => f.path.endsWith('suggested-schema.json')));
  assert.ok(plan.files.some(f => f.path.endsWith('internal-link-suggestions.md')));
  assert.ok(plan.issues.some(i => i.id === 'manual-meta-description'));
  const combined = combineIntel([graph, plan]);
  assert.ok(combined.health > 0 && combined.issues.length >= plan.issues.length);
});

test('v1.0 CLI: intel all/compare/search + audit --intel + fix --framework (dry-run, write, no overwrite)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-intel-'));
  await writeFile(join(dir, 'index.html'),
    '<!DOCTYPE html><html lang="en"><head><title>Home Page Title</title>' +
    '<meta name="description" content="A home page description that is long enough to count as real copy here."></head>' +
    `<body><h1>Home</h1><p>${words(320, 'home')}</p><a href="/guide.html">complete guide page</a>` +
    '<img src="hero.png" alt="Hero image"></body></html>');
  await writeFile(join(dir, 'guide.html'),
    '<!DOCTYPE html><html lang="en"><head><title>Guide Page Title</title></head>' +
    `<body><h1>Guide</h1><p>${words(320, 'guide')}</p><a href="/index.html">back to home</a></body></html>`);
  await writeFile(join(dir, 'orphan.html'),
    '<!DOCTYPE html><html lang="en"><head><title>Orphan Page Title</title></head>' +
    `<body><h1>Orphan</h1><p>${words(320, 'orphan')}</p></body></html>`);
  const png = Buffer.alloc(64);
  png.write('PNG', 1, 'ascii'); png.writeUInt32BE(1200, 16); png.writeUInt32BE(630, 20);
  await writeFile(join(dir, 'hero.png'), png);

  const intel = join(root, 'scripts/intel.mjs');
  const all = await run('node', [intel, 'all', dir, '--base', 'https://example.com',
    '--framework', 'next', '--map', join(dir, 'map.html'),
    '--csv', join(dir, 'r.csv'), '--html', join(dir, 'r.html')]);
  assert.match(all.stdout, /Visual summary/);
  assert.match(all.stdout, /orphan-page/);
  assert.match(all.stderr, /Dry run — nothing written/);
  assert.match(await readFile(join(dir, 'map.html'), 'utf8'), /<svg/);
  assert.match(await readFile(join(dir, 'r.csv'), 'utf8'), /orphan-page/);
  assert.match(await readFile(join(dir, 'r.html'), 'utf8'), /Problem → Why/);
  await assert.rejects(stat(join(dir, 'mendserp-fixes'))); // dry-run wrote nothing

  const json = JSON.parse((await run('node', [intel, 'graph', dir, '--json'])).stdout);
  assert.equal(json.kind, 'graph');
  assert.ok(json.nodes.some(n => n.orphan));

  // fix-plan --write creates suggested files once, never overwrites.
  await run('node', [intel, 'fix-plan', dir, '--framework', 'wordpress', '--write']);
  const wpCsv = await readFile(join(dir, 'mendserp-fixes/wordpress-yoast-rankmath.csv'), 'utf8');
  assert.match(wpCsv, /seo_title/);
  const again = await run('node', [intel, 'fix-plan', dir, '--framework', 'wordpress', '--write']);
  assert.match(again.stderr, /SKIP \(already exists/);

  // Search + compare CLIs.
  const gscPath = join(dir, 'gsc.csv');
  await writeFile(gscPath, 'Top queries,Clicks,Impressions,CTR,Position\nseo tool,10,3000,0.33%,8.1\n');
  const search = await run('node', [intel, 'search', gscPath]);
  assert.match(search.stdout, /striking-distance/);
  const aPath = join(dir, 'a.json'), bPath = join(dir, 'b.json');
  const mk = score => JSON.stringify({ score, site: true, pageCount: 5, critical: [],
    readiness: { Technical: score }, pages: [{ path: '/', score, checks: [] }], siteChecks: [] });
  await writeFile(aPath, mk(55)); await writeFile(bPath, mk(80));
  const cmp = await run('node', [intel, 'compare', aPath, bPath]);
  assert.match(cmp.stdout, /Competitor compare/);

  // audit --intel appends intelligence; fix --framework + image dimensions.
  const audit = await run('node', [join(root, 'scripts/audit.mjs'), dir,
    '--base', 'https://example.com', '--intel']);
  assert.match(audit.stdout, /Graph \+ Fix intelligence/);
  const fixDry = await run('node', [join(root, 'scripts/fix.mjs'), dir,
    '--base', 'https://example.com', '--framework', 'astro']);
  assert.match(fixDry.stdout, /width="1200" height="630"/);
  assert.match(fixDry.stderr, /Framework plan: astro/);
  await run('node', [join(root, 'scripts/fix.mjs'), dir,
    '--base', 'https://example.com', '--framework', 'astro', '--write']);
  assert.match(await readFile(join(dir, 'index.html'), 'utf8'), /width="1200" height="630"/);
  assert.match(await readFile(join(dir, 'mendserp-fixes/astro-seo.ts'), 'utf8'), /pageSeo/);
  // Idempotent: second fix run adds no duplicate dimensions.
  const fixAgain = await run('node', [join(root, 'scripts/fix.mjs'), dir,
    '--base', 'https://example.com', '--write']);
  assert.doesNotMatch(fixAgain.stdout, /dimensions measured/);
});
