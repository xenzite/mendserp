// Mendserp v1.3 Depth+Distribution tests (#18-21, #24-35).
// No real API keys anywhere: BYOK/prompt live paths are mocked with an
// injected fetchImpl, and dry-run is asserted to send nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { extractPage } from '../scripts/lib/intel.mjs';
import { analyzeMigration, analyze404Monitor, analyzeAccessibility,
  analyzeSecurityHeaders, parseHeadersText, analyzeLocalEcommerce,
  generateLlmsTxt, validateLlmsTxt, parseUrlList, closestMatch,
  contrastRatio, parseColor, normalizePath } from '../scripts/lib/depth.mjs';
import { runPromptSpotCheck, analyzePromptResults, buildPromptRequest,
  parsePromptResponse, loadPlugins, runPluginChecks, validatePluginModule,
  renderClientReport, renderClientMarkdown, jobList, runByokProvider,
  buildProviderPlan } from '../scripts/lib/distribution.mjs';
import { validateConfig } from '../scripts/lib/config.mjs';
import { LOCALES, SUPPORTED_LANGS, localizedSummary, checkName } from '../scripts/lib/i18n.mjs';
import { renderReport } from '../scripts/lib/seo.mjs';

const run = promisify(execFile);
const page = (html, url = '/') => ({ ...extractPage(html, url), html });
const shell = body => `<!doctype html><html lang="en"><head><title>T</title></head><body>${body}</body></html>`;

test('v1.3 #18 migration: kept/moved/lost, suggestions, map problems', () => {
  const oldUrls = parseUrlList('/\n/about-us\n/old-blog/seo-tips\n/gone-page\n/chain-a\n');
  const newUrls = parseUrlList('/\n/about\n/blog/seo-tips\n/final\n');
  const redirects = [
    { from: '/about-us', to: '/about', status: 301 },
    { from: '/about-us', to: '/about', status: 301 },
    { from: '/chain-a', to: '/chain-b', status: 301 },
    { from: '/chain-b', to: '/final', status: 301 },
    { from: '/loop', to: '/loop', status: 301 },
  ];
  const r = analyzeMigration({ oldUrls, newUrls, redirects });
  assert.equal(r.summary['kept (same path)'], 1);
  assert.equal(r.summary['moved (redirect to live)'], 1);
  assert.equal(r.summary.lost, 3); // seo-tips (suggested), gone-page, chain-a target missing
  const seo = r.lost.find(l => l.path === '/old-blog/seo-tips');
  assert.equal(seo.suggestion.to, '/blog/seo-tips');
  assert.ok(seo.suggestion.score >= 0.35);
  const gone = r.lost.find(l => l.path === '/gone-page');
  assert.equal(gone.suggestion, null); // never guesses
  const ids = r.issues.map(i => i.id);
  assert.ok(ids.includes('migration-duplicate-redirect'));
  assert.ok(ids.includes('migration-redirect-chain'));
  assert.ok(ids.includes('migration-redirect-loop'));
  assert.ok(ids.includes('migration-lost-url'));
  assert.ok(r.redirectMap.some(x => x.from === '/old-blog/seo-tips' && x.status === 301));
  for (const i of r.issues) {
    assert.ok(i.problem && i.why && i.solution && i.steps.length && i.verify, i.id);
    assert.equal(i.proof.page, i.page);
  }
});

test('v1.3 #18 migration verify evidence: live chain + temporary redirect', () => {
  const r = analyzeMigration({
    oldUrls: parseUrlList('/old\n/temp\n'),
    newUrls: parseUrlList('/new\n'),
    verify: {
      '/old': { status: 200, finalUrl: 'https://new.example/new',
        chain: [{ url: 'https://new.example/old', status: 301 }, { url: 'https://new.example/mid', status: 301 }] },
      '/temp': { status: 200, finalUrl: 'https://new.example/new',
        chain: [{ url: 'https://new.example/temp', status: 302 }] },
    },
  });
  assert.equal(r.summary.lost, 0);
  assert.ok(r.issues.some(i => i.id === 'migration-verified-chain'));
  assert.ok(r.issues.some(i => i.id === 'migration-temporary-redirect'));
});

test('v1.3 url list parsing: txt, csv, sitemap, crawl JSON', () => {
  assert.equal(parseUrlList('https://a.com/x\nhttps://a.com/y\n').length, 2);
  const csv = parseUrlList('url,status,hits\n/old,404,12\n');
  assert.deepEqual(csv[0], { url: '/old', status: 404, hits: 12 });
  const sm = parseUrlList('<?xml version="1.0"?><urlset><url><loc>https://a.com/</loc></url><url><loc>https://a.com/b</loc></url></urlset>');
  assert.equal(sm.length, 2);
  const crawl = parseUrlList(JSON.stringify({ crawl: { urls: [{ url: 'https://a.com/', status: 200 }] } }));
  assert.equal(crawl[0].status, 200);
  assert.equal(normalizePath('https://a.com/about/index.html'), '/about');
  assert.equal(closestMatch('/nothing-like-this', ['/pricing']), null);
});

test('v1.3 #21 404 monitor: hits order, stale, suggestion, manual', () => {
  const r = analyze404Monitor({
    broken: [
      { url: '/old-blog/seo-tips', status: 404, hits: 120, referrer: 'https://google.com/' },
      { url: '/about', status: 404, hits: 50 },
      { url: '/xyzzy', status: 404, hits: 2 },
    ],
    liveUrls: parseUrlList('/\n/about\n/blog/seo-tips\n'),
  });
  assert.equal(r.rows[0].path, '/old-blog/seo-tips');
  assert.equal(r.rows[0].suggestion, '/blog/seo-tips');
  assert.match(r.rows[1].verdict, /stale/);
  assert.match(r.rows[2].verdict, /MANUAL/);
  assert.equal(r.redirectMap.length, 1);
  assert.ok(r.issues.find(i => i.page === '/old-blog/seo-tips').severity === 'high');
});

test('v1.3 #19 accessibility: deterministic static checks', () => {
  const bad = page(`<!doctype html><html><head><title>x</title>
    <meta name="viewport" content="width=device-width, user-scalable=no"></head><body>
    <nav><a href="/">Home</a></nav><h1>Hi</h1><h3>Skip</h3>
    <img src="/a.jpg"><img src="/b.jpg" alt="">
    <input type="email" placeholder="Email">
    <label for="n">Name</label><input id="n" type="text">
    <a href="/x"></a><a href="/y">click here</a><button></button>
    <div tabindex="3">x</div><div id="dup"></div><span id="dup"></span>
    <div aria-hidden="true"><a href="/z">hidden link</a></div>
    <p style="color:#aaaaaa;background-color:#ffffff">faint text here</p>
    </body></html>`);
  const r = analyzeAccessibility([bad]);
  const ids = new Set(r.issues.map(i => i.id));
  for (const id of ['a11y-lang', 'a11y-zoom-blocked', 'a11y-img-alt', 'a11y-form-label',
    'a11y-link-name', 'a11y-link-generic', 'a11y-button-name', 'a11y-heading-skip',
    'a11y-tabindex', 'a11y-duplicate-id', 'a11y-aria-hidden-focusable',
    'a11y-contrast-inline', 'a11y-skip-link'])
    assert.ok(ids.has(id), `missing ${id}`);
  assert.equal(r.issues.filter(i => i.id === 'a11y-img-alt').length, 1); // alt="" is decorative
  assert.match(r.summary.scope, /not a WCAG/);
  const good = page(shell('<a href="#main">Skip to main content</a><nav><a href="/">Home page</a></nav><main id="main"><h1>Hi</h1><h2>Sub</h2><img src="/a.jpg" alt="Team photo"><label for="e">Email</label><input id="e" type="email"></main>'));
  assert.equal(analyzeAccessibility([good]).issues.length, 0);
  assert.equal(contrastRatio(parseColor('#000'), parseColor('#fff')), 21);
});

test('v1.3 #19 security headers: verdicts, weak values, cookies, http', () => {
  const parsed = parseHeadersText('HTTP/2 200\nserver: nginx/1.24\nx-content-type-options: nosniff\nset-cookie: sid=1; Path=/\n');
  assert.equal(parsed.status, 200);
  const r = analyzeSecurityHeaders({ url: 'https://example.com', headers: parsed.headers, status: 200 });
  const ids = r.issues.map(i => i.id);
  assert.ok(ids.includes('security-strict-transport-security'));
  assert.ok(ids.includes('security-content-security-policy'));
  assert.ok(ids.includes('security-clickjacking'));
  assert.ok(ids.includes('security-version-disclosure'));
  assert.ok(ids.includes('security-cookie-flags'));
  assert.ok(!ids.includes('security-x-content-type-options'));
  const strong = analyzeSecurityHeaders({ url: 'https://example.com', headers: {
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'content-security-policy': "default-src 'self'; frame-ancestors 'self'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=()',
    'cross-origin-opener-policy': 'same-origin',
    'set-cookie': 'sid=1; Secure; HttpOnly; SameSite=Lax',
  } });
  assert.equal(strong.issues.length, 0);
  assert.equal(strong.health, 100);
  const weak = analyzeSecurityHeaders({ url: 'http://example.com', headers: {
    'strict-transport-security': 'max-age=60',
    'content-security-policy': "default-src *; script-src 'unsafe-inline' 'unsafe-eval'",
  } });
  assert.ok(weak.issues.some(i => i.id === 'security-https' && i.severity === 'critical'));
  assert.ok(weak.issues.some(i => i.id === 'security-csp-weak'));
});

test('v1.3 #20 local: NAP consistency + incomplete schema', () => {
  const home = page(shell(`<h1>Bakery</h1><p>Call +880 1712-345678 or 01712 345678</p>
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Fixture Bakery","telephone":"+8801999999999","address":{"@type":"PostalAddress","addressLocality":"Dhaka"}}</script>`));
  const contact = page(shell('<h1>Contact</h1><p>Phone: +880 1812-000000</p>'), '/contact');
  const r = analyzeLocalEcommerce([home, contact], { mode: 'local' });
  const ids = r.issues.map(i => i.id);
  assert.ok(ids.includes('local-schema-incomplete'));
  assert.ok(ids.includes('local-nap-schema-mismatch'));
  assert.ok(ids.includes('local-nap-phone-variants'));
  const inc = r.issues.find(i => i.id === 'local-schema-incomplete');
  assert.match(inc.solution, /MANUAL/); // never invents NAP
});

test('v1.3 #20 ecommerce: product depth, facets, pagination', () => {
  const facetLinks = Array.from({ length: 6 }, (_, i) =>
    `<a href="/shoes?color=c${i}&sort=price">filter ${i}</a>`).join('');
  const product = page(`<!doctype html><html lang="en"><head><title>Red Shoes</title>
    <link rel="canonical" href="https://shop.example.com/product/red-shoes"></head><body>
    <h1>Red Shoes</h1><p>Price ৳1,500 — Add to cart</p>${facetLinks}
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Red Shoes",
    "aggregateRating":{"@type":"AggregateRating","ratingValue":"4.9"},
    "offers":{"@type":"Offer","price":"999","priceCurrency":"BDT","availability":"https://schema.org/OutOfStock"}}</script>
    </body></html>`, '/product/red-shoes');
  const paged = page(`<!doctype html><html lang="en"><head><title>Shoes page 2</title>
    <link rel="canonical" href="https://shop.example.com/shoes"></head><body><h1>Shoes</h1></body></html>`,
    '/shoes?page=2');
  const r = analyzeLocalEcommerce([product, paged], { mode: 'ecommerce' });
  const ids = r.issues.map(i => i.id);
  for (const id of ['ecom-product-schema-incomplete', 'ecom-stock-mismatch',
    'ecom-price-mismatch', 'ecom-rating-incomplete', 'ecom-faceted-urls',
    'ecom-pagination-canonical', 'ecom-breadcrumb-missing'])
    assert.ok(ids.includes(id), `missing ${id}: ${ids.join(',')}`);
});

test('v1.3 #25 llms.txt generate + validate, honest label', () => {
  const pages = [
    { ...page(shell('<h1>Home</h1>')), title: 'Acme — Widgets', description: 'Acme makes widgets.', ogSiteName: 'Acme', url: '/' },
    { ...page(shell('<h1>About</h1>'), '/about'), title: 'About Acme', description: 'Our story.', url: '/about' },
    { ...page(shell('<h1>Privacy</h1>'), '/privacy'), title: 'Privacy', description: null, url: '/privacy' },
  ];
  const txt = generateLlmsTxt(pages, { base: 'https://acme.example.com' });
  assert.match(txt, /^# Acme/);
  assert.match(txt, /> Acme makes widgets\./);
  assert.match(txt, /## Optional/);
  assert.match(txt, /\[About Acme\]\(https:\/\/acme\.example\.com\/about\): Our story\./);
  const ok = validateLlmsTxt(txt, { knownUrls: ['/', '/about', '/privacy'] });
  assert.equal(ok.issues.filter(i => i.severity === 'high').length, 0);
  assert.match(ok.summary.honesty, /not a ranking factor/);
  const bad = validateLlmsTxt('- [X](/relative)\n- [X](/relative)\n- [Dead](https://acme.example.com/gone)\n',
    { knownUrls: ['/'] });
  const ids = bad.issues.map(i => i.id);
  for (const id of ['llms-no-h1', 'llms-no-summary', 'llms-no-sections',
    'llms-relative-links', 'llms-duplicate-links', 'llms-dead-links'])
    assert.ok(ids.includes(id), `missing ${id}`);
});

test('v1.3 #24 prompt spot-check: dry-run sends nothing, no key shown', async () => {
  let called = false;
  const r = await runPromptSpotCheck({ brand: 'Acme', domain: 'acme.example.com',
    env: { OPENAI_API_KEY: 'sk-test-secret-value' },
    fetchImpl: async () => { called = true; throw new Error('must not be called'); } });
  assert.equal(called, false);
  assert.match(r.summary.label, /DRY RUN/);
  assert.equal(r.summary['key configured'], 'yes (value never shown)');
  assert.ok(!JSON.stringify(r).includes('sk-test-secret-value'));
  const req = buildPromptRequest('gemini', { prompt: 'hi' });
  assert.ok(!req.url.includes('key='));
  assert.match(req.headers.join(' '), /x-goog-api-key: \$GEMINI_API_KEY/);
});

test('v1.3 #24 prompt live path with mocked provider (no real key)', async () => {
  const fetchImpl = async (url, opts) => {
    assert.equal(opts.headers.authorization, 'Bearer mock-key');
    const body = JSON.parse(opts.body);
    const prompt = body.messages[0].content;
    const text = prompt.includes('What is')
      ? 'Acme is a widget maker. Source: https://acme.example.com/about'
      : 'Try OtherBrand instead.';
    return { ok: true, status: 200, json: async () => ({
      choices: [{ message: { content: text } }], citations: ['https://acme.example.com/about'] }) };
  };
  const r = await runPromptSpotCheck({ brand: 'Acme', domain: 'acme.example.com',
    prompts: ['What is Acme?', 'Best widgets?'], env: { OPENAI_API_KEY: 'mock-key' },
    fetchImpl, dryRun: false });
  assert.match(r.summary.label, /SAMPLE/);
  assert.equal(r.summary['brand mentionedPct'], 50);
  assert.ok(r.issues.some(i => i.id === 'prompt-brand-absent'));
  assert.ok(!JSON.stringify(r).includes('mock-key'));
  await assert.rejects(
    runPromptSpotCheck({ brand: 'Acme', domain: 'x.com', env: {}, dryRun: false }),
    /OPENAI_API_KEY/);
  const parsed = parsePromptResponse('perplexity',
    { choices: [{ message: { content: 'see https://a.com/x' } }], citations: ['https://b.com'] });
  assert.deepEqual(parsed.citations.sort(), ['https://a.com/x', 'https://b.com']);
  const analysed = analyzePromptResults(
    [{ prompt: 'p', provider: 'openai', model: 'm', text: 'Acme!', citations: [] }],
    { brand: 'Acme', domain: 'acme.example.com' });
  assert.ok(analysed.issues.some(i => i.id === 'prompt-domain-not-cited'));
});

test('v1.3 #29 plugins: validation, local-only loading, run + errors', async () => {
  assert.ok(validatePluginModule({ default: { name: 'x', checks: [] } }).errors.length);
  assert.ok(validatePluginModule({ default: { name: 'x', checks: [{ id: 'Bad ID', description: 'd', run: () => true }] } }).errors.length);
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-plugin-'));
  await writeFile(join(dir, 'my.mjs'), `export default { name: 'mine', checks: [
    { id: 'has-h1', description: 'Page has an H1', run: p => p.h1.length > 0 },
    { id: 'boom', description: 'Always throws', run: () => { throw new Error('kaboom'); } },
  ] };`);
  const { plugins, errors } = await loadPlugins(['./my.mjs'], { baseDir: dir });
  assert.deepEqual(errors, []);
  const remote = await loadPlugins(['https://evil.example.com/x.mjs', 'some-package'], { baseDir: dir });
  assert.equal(remote.plugins.length, 0);
  assert.equal(remote.errors.length, 2);
  const r = await runPluginChecks(plugins, [page(shell('<h1>Hi</h1>')), page(shell('<p>no h1</p>'), '/b')]);
  assert.ok(r.issues.some(i => i.id === 'has-h1' && i.page === '/b'));
  assert.ok(r.issues.some(i => i.id === 'plugin-boom-error'));
  // Config validation: plugins + report keys
  assert.equal(validateConfig({ plugins: ['./x.mjs'], report: { client: 'Acme', logo: 'https://a.com/l.png' } }).errors.length, 0);
  assert.ok(validateConfig({ plugins: ['https://evil.example.com/x.mjs'] }).errors.length);
  assert.ok(validateConfig({ report: { logo: 'javascript:alert(1)' } }).errors.length);
  assert.ok(validateConfig({ report: { nope: 'x' } }).errors.length);
});

test('v1.3 #30 client report: logo slot, job numbers, print CSS', () => {
  const result = { score: 62, pageCount: 3, critical: [],
    readiness: { Technical: 70, Content: 55 }, engines: { Google: 66 },
    topFixes: [
      { id: 'h1', severity: 'high', weight: 8, pages: 2, problem: 'Missing H1', why: 'w', solution: '<h1>Title</h1>', steps: ['Add it'], verify: 'Re-audit', impact: 'high', effort: 'manual', evidence: '0 h1' },
      { id: 'favicon', severity: 'low', weight: 1, pages: 3, problem: 'No favicon', why: 'w', solution: '<link rel="icon">', steps: [], verify: 'Re-audit', impact: 'low', effort: 'auto' },
    ] };
  const jobs = jobList(result);
  assert.equal(jobs[0].job, 'JOB-001');
  assert.equal(jobs[0].id, 'h1'); // severity order
  const html = renderClientReport(result, { target: 'https://acme.example.com', client: 'Acme Ltd' });
  assert.match(html, /Your logo here/);
  assert.match(html, /@page/);
  assert.match(html, /JOB-001/);
  assert.match(html, /Acme Ltd/);
  assert.match(html, /not a ranking guarantee/);
  const withLogo = renderClientReport(result, { client: 'Acme', logo: 'https://acme.example.com/logo.png' });
  assert.match(withLogo, /<img class="logo" src="https:\/\/acme\.example\.com\/logo\.png"/);
  assert.doesNotMatch(withLogo, /Your logo here/);
  assert.match(renderClientMarkdown(result, { client: 'Acme' }), /\| JOB-001 \|/);
});

test('v1.3 #31 i18n: bn/es/hi/pt/fr/de core summaries', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['en', 'bn', 'es', 'hi', 'pt', 'fr', 'de']);
  const result = { score: 40, topFixes: [{ id: 'title' }, { id: 'canonical' }] };
  for (const lang of ['bn', 'es', 'hi', 'pt', 'fr', 'de']) {
    const s = localizedSummary(result, lang);
    assert.ok(s.includes('40/100'), lang);
    assert.ok(s.includes(checkName('title', lang)), lang);
    assert.notEqual(checkName('title', lang), 'title', lang);
    assert.ok(LOCALES[lang].strings.heading.length > 2);
  }
  assert.equal(localizedSummary(result, 'en'), '');
  // Full report carries the localized section; English stays clean.
  const auditLike = { score: 40, pageCount: 1, checks: [], siteChecks: [], topFixes: result.topFixes,
    readiness: {}, engines: {}, critical: [] };
  assert.match(renderReport(auditLike, 'x', 'es'), /Corrige esto primero/);
  assert.doesNotMatch(renderReport(auditLike, 'x', 'en'), /Corrige/);
});

test('v1.3 #32-35 BYOK: dry-run plans, honest labels, mocked live', async () => {
  for (const provider of ['commoncrawl', 'openpagerank', 'dataforseo', 'rank']) {
    let called = false;
    const r = await runByokProvider(provider, { domain: 'example.com', keywords: ['seo'],
      env: {}, fetchImpl: async () => { called = true; } });
    assert.equal(called, false, provider);
    assert.match(r.summary.label, /DRY RUN/);
    assert.ok(r.summary.limits.length > 20, provider);
  }
  const plan = buildProviderPlan('dataforseo', { domain: 'example.com', keywords: ['seo'], env: {} });
  assert.equal(plan.configured, false);
  assert.match(plan.cost, /PAID/);
  await assert.rejects(runByokProvider('openpagerank', { domain: 'example.com', env: {}, dryRun: false }),
    /MENDSERP_OPENPAGERANK_KEY/);
  // Mocked Common Crawl live (no key needed)
  const ccFetch = async url => url.includes('collinfo')
    ? { ok: true, status: 200, json: async () => [{ id: 'CC-MAIN-2026-01' }] }
    : { ok: true, status: 200, text: async () => '{"url":"example.com/","timestamp":"20260101000000","status":"200","mime":"text/html"}\n' };
  const cc = await runByokProvider('commoncrawl', { domain: 'example.com', env: {}, fetchImpl: ccFetch, dryRun: false });
  assert.equal(cc.summary.captures, 1);
  assert.match(cc.summary.label, /LIVE sample/);
  // Mocked OpenPageRank live; key never leaks into the report
  const opr = await runByokProvider('openpagerank', { domain: 'example.com',
    env: { MENDSERP_OPENPAGERANK_KEY: 'mock-secret' }, dryRun: false,
    fetchImpl: async (url, opts) => {
      assert.equal(opts.headers['API-OPR'], 'mock-secret');
      assert.ok(!url.includes('mock-secret'));
      return { ok: true, status: 200, json: async () => ({ response: [{ domain: 'example.com', page_rank_decimal: 5.5, rank: 12345, status_code: 200 }] }) };
    } });
  assert.equal(opr.summary['page rank (0-10, their scale)'], 5.5);
  assert.ok(!JSON.stringify(opr).includes('mock-secret'));
});

test('v1.3 CLI: migration + prompts dry-run + byok dry-run + llms', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-v13-'));
  await writeFile(join(dir, 'old.txt'), '/\n/old-blog/seo-tips\n');
  await writeFile(join(dir, 'new.txt'), '/\n/blog/seo-tips\n');
  const mig = await run('node', ['scripts/intel.mjs', 'migration', join(dir, 'old.txt'), join(dir, 'new.txt'),
    '--map-out', join(dir, 'redirects.csv'), '--json']);
  const migJson = JSON.parse(mig.stdout);
  assert.equal(migJson.kind, 'migration');
  assert.match(await readFile(join(dir, 'redirects.csv'), 'utf8'), /\/old-blog\/seo-tips,\/blog\/seo-tips,301/);
  const prompts = await run('node', ['scripts/intel.mjs', 'prompts', '--brand', 'Acme', '--domain', 'acme.example.com']);
  assert.match(prompts.stdout, /DRY RUN/);
  assert.match(prompts.stdout, /Visual summary/);
  const byok = await run('node', ['scripts/intel.mjs', 'byok', 'commoncrawl', 'example.com']);
  assert.match(byok.stdout, /DRY RUN/);
  const llms = await run('node', ['scripts/intel.mjs', 'llms', 'test/fixtures/good-site', '--lang', 'fr']);
  assert.match(llms.stdout, /llms\.txt/);
  assert.match(llms.stdout, /Corrigez ceci en premier/);
  await assert.rejects(run('node', ['scripts/intel.mjs', 'prompts', '--brand', 'Acme', '--domain', 'x.com', '--live'],
    { env: { ...process.env, OPENAI_API_KEY: '' } }), /OPENAI_API_KEY/);
});
