import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoAudit, soft404Verdict, indexabilityMatrix, schemaGraph, EXCLUDED_CHECKS, renderAutoMarkdown } from '../scripts/lib/auto.mjs';
import { auditHtml, DEFAULT_USER_AGENT } from '../scripts/lib/seo.mjs';
import { MCP_TOOLS } from '../scripts/lib/mcp.mjs';

const page = (title, body = '', head = '') =>
  `<html lang="en"><head><title>${title}</title><meta name="description" content="${title} — a useful description long enough to pass the length check easily."><meta name="viewport" content="width=device-width">${head}</head><body><h1>${title}</h1><p>${'Real useful content for visitors and search engines. '.repeat(40)}</p>${body}</body></html>`;
const canon = p => `<link rel="canonical" href="https://example.com${p}">`;

function fakeSite() {
  const routes = {
    '/robots.txt': { body: 'User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n' },
    '/sitemap.xml': { body: `<?xml version="1.0"?><urlset><url><loc>https://example.com/</loc></url><url><loc>https://example.com/shop</loc></url><url><loc>https://example.com/cart</loc></url></urlset>` },
    '/manifest.json': { body: JSON.stringify({ name: 'Example Shop', short_name: 'Example' }) },
    '/': { headers: { 'content-encoding': 'gzip', 'strict-transport-security': 'max-age=63072000' },
      body: page('Example Shop Home', '<a href="/shop">Shop products</a><a href="/cart">Cart</a><a href="https://other.example/dead">Partner</a>',
        canon('/') + '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://example.com/#org","name":"Example","url":"https://example.com/"},{"@type":"WebSite","@id":"https://example.com/#site","name":"Example","url":"https://example.com/","publisher":{"@id":"https://example.com/#org"}}]}</script>') },
    '/shop': { body: page('Shop Products Online', '<a href="/">Home</a><a href="/shop?sort=trending">Trending</a>', canon('/shop')) },
    '/cart': { body: page('Your Cart', '', '<meta name="robots" content="noindex,nofollow">' + canon('/cart')) },
  };
  const fetchImpl = async url => {
    const u = new URL(url);
    if (u.hostname === 'other.example') return { ok: false, status: 404, headers: { get: () => 'text/html' }, text: async () => 'gone' };
    if (u.pathname.startsWith('/mendserp-not-found-probe-'))
      return { ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => page('404 Page Not Found') };
    const r = routes[u.pathname] || (u.search ? routes[u.pathname] : null) || { status: 404, body: 'not found' };
    const status = r.status ?? 200;
    const headers = { 'content-type': u.pathname.endsWith('.xml') ? 'application/xml' : u.pathname.endsWith('.json') ? 'application/json' : u.pathname.endsWith('.txt') ? 'text/plain' : 'text/html', ...(r.headers || {}) };
    return { ok: status >= 200 && status < 300, status, headers: { get: n => headers[n.toLowerCase()] ?? null }, text: async () => r.body };
  };
  return fetchImpl;
}

test('v2 auto: one URL runs all phases with excluded checks + generators', async () => {
  const r = await autoAudit('https://example.com', { fetchImpl: fakeSite(), render: 'never', maxPages: 20 });
  assert.equal(r.meta.detectedFramework, 'Static');
  assert.equal(r.phases.length, 6);
  assert.equal(r.siteFiles.manifest.present, true);
  assert.equal(r.siteFiles.llms.present, false);
  assert.ok(r.siteFiles.generated.llmsTxt.includes('#'));
  assert.ok(r.excludedChecks.length >= 7);
  assert.equal(r.soft404.soft404, true);
  assert.ok(r.issues.some(i => i.id === 'soft-404'));
  assert.ok(r.issues.some(i => i.id === 'broken-external-link'));
  assert.ok(r.issues.every(i => i.problem && i.why && i.exactSolution && i.beginnerSteps?.length && i.codeExample?.code && i.verify));
  const cart = r.indexability.find(x => x.url.endsWith('/cart'));
  assert.equal(cart.verdict, 'intentional-noindex-utility');
  assert.ok(cart.conflicts.some(c => c.includes('sitemap')));
  assert.ok(r.schemaGraph.definedIds.some(d => d.id.endsWith('#org')));
  assert.ok(renderAutoMarkdown(r).includes('Not checked from a URL alone'));
});

test('v2 utility noindex does not cap score; query canonical variant passes', () => {
  const cart = auditHtml(page('Cart', '', '<meta name="robots" content="noindex">'), { url: 'https://example.com/cart' });
  assert.equal(cart.checks.find(c => c.id === 'indexable').status, 'pass');
  assert.equal(cart.critical.length, 0);
  const variant = auditHtml(page('Shop', '', canon('/shop')), { url: 'https://example.com/shop?sort=trending' });
  assert.equal(variant.checks.find(c => c.id === 'canonical-match').status, 'pass');
});

test('v2 helpers: soft404, matrix, schema graph, UA, MCP schema', () => {
  assert.equal(soft404Verdict({ status: 404, html: 'x' }).soft404, false);
  assert.equal(soft404Verdict({ status: 200, html: page('Not Found') }).soft404, true);
  const m = indexabilityMatrix([{ url: 'https://e.com/a', status: 200, metaRobots: 'noindex', canonical: 'https://e.com/a', finalUrl: 'https://e.com/a', robotsAllowed: true }], { sitemapUrls: new Set(['https://e.com/a']) });
  assert.equal(m[0].verdict, 'noindex'); assert.ok(m[0].conflicts.length);
  const g = schemaGraph([{ url: 'https://e.com/', html: '<script type="application/ld+json">{"@type":"WebPage","publisher":{"@id":"https://e.com/#org"}}</script>' }]);
  assert.ok(g.issues.some(i => i.id === 'schema-id-dangling'));
  assert.match(DEFAULT_USER_AGENT, /Mendserp\/2\.0\.2/);
  const auto = MCP_TOOLS.find(t => t.name === 'auto');
  assert.deepEqual(auto.inputSchema.required, ['url']);
  assert.ok(EXCLUDED_CHECKS.every(x => x.why && x.how));
});
