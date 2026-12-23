import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { isPrivateIp, assertPublicUrl, safeFetch, renderReport, renderHtmlReport,
  renderCsvReport, cleanJsonReport } from '../scripts/lib/seo.mjs';
import { crawlSite, parseRobots, robotsAllows, parseSitemap,
  validateSitemapEntries, validateSchema } from '../scripts/lib/crawl.mjs';
const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

const page = (title, body = '', head = '') =>
  `<html lang="en"><head><title>${title}</title><meta name="description" content="${title} — a useful page description that is long enough to pass the length check easily.">${head}</head><body><h1>${title}</h1><p>${'Real content words for this page. '.repeat(40)}</p>${body}</body></html>`;
const canon = path => `<link rel="canonical" href="https://example.com${path}">`;

// A small fake site exercising every v0.9 crawl path. fetchImpl is injected,
// so no network is touched; lookupImpl proves DNS validation runs.
function fakeSite() {
  const calls = [];
  const routes = {
    '/robots.txt': { body: 'User-agent: *\nDisallow: /private\n\nSitemap: https://example.com/sitemap.xml\n' },
    '/llms.txt': { body: '# Example\n' },
    '/sitemap.xml': { body: `<?xml version="1.0"?><sitemapindex><sitemap><loc>https://example.com/sitemap-pages.xml</loc></sitemap></sitemapindex>` },
    '/sitemap-pages.xml': { body: `<?xml version="1.0"?><urlset>
      <url><loc>https://example.com/</loc><lastmod>2026-12-01</lastmod></url>
      <url><loc>https://example.com/about</loc></url>
      <url><loc>https://example.com/about</loc></url>
      <url><loc>https://example.com/orphan</loc><lastmod>2999-01-01</lastmod><priority>2</priority></url>
      <url><loc>https://example.com/gone</loc></url>
      <url><loc>https://example.com/noindex-page</loc></url>
      <url><loc>https://example.com/private</loc></url>
      <url><loc>http://example.com/http-page</loc></url>
    </urlset>` },
    '/': { headers: { 'content-encoding': 'gzip' }, body: page('Home page title here',
      '<a href="/about">About</a><a href="/a">A</a><a href="/loop-a">Loop</a><a href="/old">Old</a>'
      + '<a href="/missing">Missing</a><a href="/private">Private</a><a href="/xrobots">X</a>'
      + '<a href="/deep1">Deep</a><a href="/big">Big</a><a href="/to-metadata">Meta</a>'
      + '<a href="https://other.example/x">External</a>', canon('/')) },
    '/about': { body: page('About page title here', '<a href="/">Home</a>',
      canon('/about') + '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Widget"}</script>') },
    '/orphan': { body: page('Orphan page title here', '', canon('/orphan')
      + '<script type="application/ld+json">{not json</script>') },
    '/gone': { status: 404, body: 'not found' },
    '/noindex-page': { body: page('Noindex page title', '', '<meta name="robots" content="noindex">' + canon('/noindex-page')) },
    '/private': { body: page('Private page title', '', canon('/private')) },
    '/http-page': { body: page('Http page title here', '', canon('/http-page')) },
    '/a': { body: page('Page A title here ok', '', canon('/b')) },
    '/b': { body: page('Page B title here ok', '', canon('/c')) },
    '/c': { body: page('Page C title here ok', '', canon('/c')) },
    '/loop-a': { body: page('Loop A title here ok', '', canon('/loop-b')) },
    '/loop-b': { body: page('Loop B title here ok', '', canon('/loop-a')) },
    '/old': { status: 301, headers: { location: '/older' }, body: '' },
    '/older': { status: 301, headers: { location: '/about' }, body: '' },
    '/missing': { status: 404, body: 'nope' },
    '/xrobots': { headers: { 'x-robots-tag': 'noindex' }, body: page('XRobots page title', '', canon('/xrobots')) },
    '/deep1': { body: page('Deep one title here', '<a href="/deep2">d2</a>', canon('/deep1')) },
    '/deep2': { body: page('Deep two title here', '<a href="/deep3">d3</a>', canon('/deep2')) },
    '/deep3': { body: page('Deep three title ok', '<a href="/deep4">d4</a>', canon('/deep3')) },
    '/deep4': { body: page('Deep four title here', '', canon('/deep4')) },
    '/big': { body: page('Big page title here ok', `<p>${'x'.repeat(12000)}</p>`, canon('/big')) },
    '/to-metadata': { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' }, body: '' },
  };
  const fetchImpl = async url => {
    calls.push(url);
    const { pathname } = new URL(url);
    const r = routes[pathname] || { status: 404, body: 'not found' };
    const status = r.status ?? 200;
    const headers = { 'content-type': pathname.endsWith('.xml') ? 'application/xml'
      : pathname.endsWith('.txt') ? 'text/plain' : 'text/html', ...(r.headers || {}) };
    return { ok: status >= 200 && status < 300, status,
      headers: { get: n => headers[n.toLowerCase()] ?? null },
      text: async () => r.body };
  };
  return { fetchImpl, calls };
}

test('v0.9 SSRF guard: private/reserved/metadata addresses are blocked', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.1.1', '172.31.255.1', '192.168.1.1',
    '169.254.169.254', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1'])
    assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:2800:220:1:248:1893:25c8:1946'])
    assert.equal(isPrivateIp(ip), false, ip);
  await assert.rejects(assertPublicUrl('http://localhost/admin'), /SSRF guard/);
  await assert.rejects(assertPublicUrl('http://2130706433/'), /SSRF guard/); // 127.0.0.1 as integer
  await assert.rejects(assertPublicUrl('http://metadata.google.internal/'), /SSRF guard/);
  await assert.rejects(assertPublicUrl('file:///etc/passwd'), /not http/);
  await assert.rejects(assertPublicUrl('https://user:pass@example.com/'), /credentials/);
  await assert.rejects(assertPublicUrl('https://evil.example/', {
    lookupImpl: async () => [{ address: '10.1.2.3', family: 4 }] }), /resolves to private/);
  const ok = await assertPublicUrl('https://example.com/', { lookupImpl: publicLookup });
  assert.equal(ok.hostname, 'example.com');
  // Explicit opt-in for your own dev server only.
  await assertPublicUrl('http://127.0.0.1:3000/', { allowPrivate: true });
});

test('v0.9 safeFetch: redirect to metadata blocked, loop + size cap + timeout', async () => {
  const { fetchImpl, calls } = fakeSite();
  const blocked = await safeFetch('https://example.com/to-metadata', { fetchImpl, lookupImpl: publicLookup });
  assert.equal(blocked.blocked, true);
  assert.match(blocked.error, /169\.254\.169\.254/);
  assert.ok(!calls.some(u => u.includes('169.254')), 'metadata address must never be fetched');
  assert.equal(blocked.redirectChain.length, 1);

  const loopFetch = async () => ({ ok: false, status: 302,
    headers: { get: n => n === 'location' ? '/loop' : null }, text: async () => '' });
  const loop = await safeFetch('https://example.com/loop', { fetchImpl: loopFetch, lookupImpl: publicLookup });
  assert.equal(loop.loop, true);

  const bigFetch = async () => ({ ok: true, status: 200,
    headers: { get: () => 'text/html' }, text: async () => 'x'.repeat(5000) });
  const capped = await safeFetch('https://example.com/', { fetchImpl: bigFetch, lookupImpl: publicLookup, maxBytes: 1000 });
  assert.equal(capped.truncated, true); assert.equal(capped.bytes, 1000);

  const hangFetch = (url, opts) => new Promise((_, reject) =>
    opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const timed = await safeFetch('https://example.com/', { fetchImpl: hangFetch, lookupImpl: publicLookup, timeoutMs: 50 });
  assert.equal(timed.timedOut, true);
});

test('v0.9 robots: longest-match, wildcards, agent groups, validation', () => {
  const parsed = parseRobots([
    'User-agent: *', 'Disallow: /private', 'Allow: /private/public', 'Disallow: /*.pdf$',
    '', 'User-agent: mendserp', 'Disallow: /slow', 'Crawl-delay: 2',
    'Sitemap: /relative.xml', 'nonsense line',
  ].join('\n'));
  assert.equal(robotsAllows(parsed, 'https://x.example/private/a', 'googlebot').allowed, false);
  assert.equal(robotsAllows(parsed, 'https://x.example/private/public/a', 'googlebot').allowed, true);
  assert.equal(robotsAllows(parsed, 'https://x.example/doc.pdf', 'googlebot').allowed, false);
  assert.equal(robotsAllows(parsed, 'https://x.example/doc.pdf?x=1', 'googlebot').allowed, true);
  assert.equal(robotsAllows(parsed, 'https://x.example/slow', 'mendserp').allowed, false);
  assert.equal(robotsAllows(parsed, 'https://x.example/private/a', 'mendserp').allowed, true);
  assert.ok(parsed.issues.some(i => /not an absolute URL/.test(i.message)));
  assert.ok(parsed.issues.some(i => /not "field: value"/.test(i.message)));
  assert.equal(parseRobots(null).present, false);
});

test('v0.9 sitemap + schema deep validation', () => {
  const idx = parseSitemap('<sitemapindex><sitemap><loc>https://example.com/a.xml</loc></sitemap></sitemapindex>');
  assert.equal(idx.kind, 'index'); assert.equal(idx.entries.length, 1);
  const issues = validateSitemapEntries([
    { loc: 'https://example.com/a', lastmod: '2999-01-01', priority: '2', changefreq: 'sometimes' },
    { loc: 'https://example.com/a' },
    { loc: '/relative' },
    { loc: 'https://other.example/b' },
  ], { origin: 'https://example.com' });
  const text = issues.map(i => i.message).join('\n');
  assert.match(text, /future/); assert.match(text, /priority/); assert.match(text, /changefreq/);
  assert.match(text, /duplicate/); assert.match(text, /not an absolute/); assert.match(text, /different host/);

  const good = validateSchema('<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"H","author":{"@type":"Person","name":"A"},"datePublished":"2026-12-01"}</script>', 'https://example.com/a');
  assert.deepEqual(good.richEligible, ['Article']); assert.equal(good.issues.length, 0);
  const bad = validateSchema('<script type="application/ld+json">{"@type":"Product","name":"W"}</script>'
    + '<script type="application/ld+json">{"@context":"https://schema.org","@type":"HowTo","name":"x","step":[]}</script>', 'https://example.com/p');
  const badText = bad.issues.map(i => i.message).join('\n');
  assert.match(badText, /offers/); assert.match(badText, /no "@context"/); assert.match(badText, /HowTo.*removed/);
});

test('v0.9 crawl: BFS + sitemap seed, status/redirect/canonical/orphan/X-Robots proof', async () => {
  const { fetchImpl, calls } = fakeSite();
  const r = await crawlSite('https://example.com/', { fetchImpl, lookupImpl: publicLookup, delayMs: 0, concurrency: 4 });
  assert.equal(r.site, true); assert.ok(r.crawl);
  const byUrl = u => r.crawl.urls.find(x => x.url === u);
  const issueIds = r.crawl.issues.map(i => i.id);
  // BFS found link-only pages; sitemap seed found the orphan.
  assert.ok(byUrl('https://example.com/deep4')); assert.equal(byUrl('https://example.com/deep4').depth, 4);
  assert.ok(byUrl('https://example.com/orphan')); assert.equal(byUrl('https://example.com/orphan').inlinks, 0);
  assert.equal(byUrl('https://example.com/').compressed, true);
  assert.equal(byUrl('https://example.com/xrobots').xRobotsTag, 'noindex');
  assert.equal(byUrl('https://example.com/xrobots').indexable, false);
  assert.equal(byUrl('https://example.com/about').indexable, true);
  // Robots-blocked page was never fetched.
  assert.ok(!calls.some(u => u.endsWith('/private')), calls.join(','));
  assert.equal(byUrl('https://example.com/private').robotsAllowed, false);
  // External links counted, not fetched.
  assert.ok(r.crawl.summary.externalLinks >= 1);
  assert.ok(!calls.some(u => u.includes('other.example')));
  for (const id of ['orphan', 'deep-page', 'redirect-chain', 'x-robots-noindex',
    'sitemap-noindex', 'sitemap-blocked', 'canonical-chain', 'canonical-loop',
    'no-compression', 'ssrf-blocked', 'broken-internal-link', 'http-error',
    'sitemap-issue', 'schema-issue'])
    assert.ok(issueIds.includes(id), `missing issue ${id}: ${issueIds.join(',')}`);
  // Every issue carries the full Problem->Why->Solution->Steps->Verify + proof.
  for (const i of r.crawl.issues) {
    assert.ok(i.problem && i.why && i.solution && i.steps.length >= 3 && i.verify, i.id);
    assert.ok(i.proof.page && i.proof.observed && i.proof.exactChange, i.id);
  }
  // Site checks + score integration.
  for (const id of ['crawl-status', 'crawl-redirects', 'crawl-indexability',
    'crawl-canonical-chain', 'crawl-orphans', 'sitemap-deep', 'schema-deep'])
    assert.equal(r.siteChecks.find(c => c.id === id).status, 'fail', id);
  assert.ok(r.crawl.health < 100 && r.crawl.health >= 0);
  assert.ok(r.crawl.summary.sitemapUrls >= 7);
  // Reports in every format carry the crawl section.
  const md = renderReport(r, 'https://example.com/');
  assert.match(md, /Crawl health\s+█/); assert.match(md, /## Crawl — link-following BFS/);
  assert.match(md, /orphan/); assert.match(md, /\*\*Problem:\*\*/); assert.match(md, /\*\*Verify:\*\*/);
  const html = renderHtmlReport(r, 'https://example.com/');
  assert.match(html, /Crawl — link-following BFS/); assert.match(html, /X-Robots-Tag: noindex/);
  const csv = renderCsvReport(r, 'https://example.com/');
  assert.match(csv, /crawl-url/); assert.match(csv, /canonical-loop/);
  const clean = cleanJsonReport(r, 'https://example.com/');
  assert.ok(clean.crawl && clean.crawl.summary.crawled > 10 && clean.crawl.issues.length > 5);
});

test('v0.9 crawl: --max-pages cap and clean site passes crawl checks', async () => {
  const { fetchImpl } = fakeSite();
  const capped = await crawlSite('https://example.com/', { fetchImpl, lookupImpl: publicLookup, delayMs: 0, maxPages: 3 });
  assert.ok(capped.crawl.summary.crawled <= 3);
  assert.equal(capped.crawl.summary.truncated, true);

  const cleanRoutes = {
    '/robots.txt': 'User-agent: *\nAllow: /\n\nSitemap: https://clean.example/sitemap.xml\n',
    '/sitemap.xml': '<urlset><url><loc>https://clean.example/</loc></url><url><loc>https://clean.example/about</loc></url></urlset>',
    '/llms.txt': '# Clean\n',
    '/': page('Clean home title ok', '<a href="/about">About</a>',
      '<link rel="canonical" href="https://clean.example/">'),
    '/about': page('Clean about title ok', '<a href="/">Home</a>',
      '<link rel="canonical" href="https://clean.example/about">'),
  };
  const cleanFetch = async url => {
    const { pathname } = new URL(url);
    const body = cleanRoutes[pathname];
    return { ok: body != null, status: body != null ? 200 : 404,
      headers: { get: n => n === 'content-encoding' ? 'br' : n === 'content-type' ? 'text/html' : null },
      text: async () => body ?? '' };
  };
  const clean = await crawlSite('https://clean.example/', { fetchImpl: cleanFetch, lookupImpl: publicLookup, delayMs: 0 });
  assert.equal(clean.crawl.issues.length, 0, JSON.stringify(clean.crawl.issues, null, 1));
  assert.equal(clean.crawl.health, 100);
  assert.equal(clean.siteChecks.find(c => c.id === 'crawl-status').status, 'pass');
});

test('v0.9 CLI: crawl flags, SSRF refusal, --allow-private local server', async () => {
  await assert.rejects(run('node', [join(root, 'scripts/audit.mjs'), 'https://example.com', '--crawl', '--max-pages', '0']),
    e => e.code === 2 && /--max-pages/.test(e.stderr));
  // Localhost is refused by default — no fetch happens.
  await assert.rejects(run('node', [join(root, 'scripts/audit.mjs'), 'http://127.0.0.1:9/', '--crawl', '--crawl-delay', '0']),
    e => /SSRF guard|Could not crawl/.test(e.stderr + e.stdout));

  const server = createServer((req, res) => {
    const routes = {
      '/robots.txt': 'User-agent: *\nAllow: /\n',
      '/sitemap.xml': `<urlset><url><loc>http://127.0.0.1:${server.address().port}/</loc></url></urlset>`,
      '/llms.txt': '# Local\n',
      '/': page('Local home title ok', '<a href="/about">About</a>'),
      '/about': page('Local about title ok', '<a href="/">Home</a>'),
    };
    const body = routes[req.url];
    res.writeHead(body ? 200 : 404, { 'content-type': 'text/html' });
    res.end(body ?? 'nope');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}/`;
    const { stdout } = await run('node', [join(root, 'scripts/audit.mjs'), base,
      '--crawl', '--allow-private', '--max-pages', '10', '--crawl-delay', '0', '--json']);
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.crawl.summary.crawled, 2);
    assert.ok(parsed.crawl.urls.every(u => u.status === 200));
  } finally { server.close(); }
});
