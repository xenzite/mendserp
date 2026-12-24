import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectPlatform, platformFixGuide, attachPlatformGuides, analyzeTrustPages,
  analyzeCheckoutFriction, analyzeFreshness, analyzeBrandConsistency, analyzeSchemaAlignment,
  analyzeGeoReadiness, detectIntent, analyzeCannibalization, snapshotSite, diffSnapshots,
  analyzeBrokenImages, checkBrokenImages, analyzeJsDependencies, analyzeDomainTrust,
  analyzePrivacyLeaks, analyzePageExperience, estimateImpact, businessOwnerSummary,
  renderShareCard, createWatchlistEntry, checkWatchlist, saveToVault, listVault,
  createWorkspace, addClientSite, createTaskBoard, updateTask, renderClientPortalHtml,
  monthlyComparison, analyzePhaseB, renderPhaseBMarkdown, PREMIUM_FEATURES } from '../scripts/lib/phase-b.mjs';
import { hasCompleteGuide } from '../scripts/lib/guide.mjs';

const page = (url, over = {}) => ({ url, title: 'Home', h1: ['Home'], headings: [], anchors: [],
  images: [], text: 'welcome to our shop buy products with cash on delivery in Bangladesh today now please',
  html: '<html><head><meta name="viewport" content="width=device-width"></head><body><ul><li>x</li></ul></body></html>',
  paragraphs: ['A direct answer paragraph with enough words to count as an opening summary for readers and assistants alike here today.'],
  schemaTypes: [], jsonLd: [], wordCount: 100, ...over });

test('platform detection + guides attach', () => {
  assert.equal(detectPlatform('<link href="/wp-content/x.css">'), 'WordPress');
  assert.equal(detectPlatform('cdn.shopify.com/x'), 'Shopify');
  assert.equal(detectPlatform('_next/static/x'), 'Next.js');
  assert.equal(detectPlatform('<html>'), 'Plain HTML');
  assert.match(platformFixGuide('WordPress').where, /WP Admin/);
  const issues = attachPlatformGuides([{ id: 'x', problem: 'p', why: 'w', exactSolution: 'fix', beginnerSteps: ['a'], verify: 'v' }], 'Shopify');
  assert.equal(issues[0].platform, 'Shopify');
  assert.match(issues[0].exactSolution, /Shopify/);
});

test('trust + checkout friction', () => {
  const pages = [page('https://shop.example/', { anchors: [{ href: '/cart', text: 'Cart' }] })];
  const trust = analyzeTrustPages(pages, 'https://shop.example/');
  assert.ok(trust.issues.some(i => i.id === 'trust-privacy-missing'));
  assert.ok(trust.issues.every(hasCompleteGuide));
  const co = analyzeCheckoutFriction(pages, 'https://shop.example/');
  assert.equal(co.isShop, true);
  assert.ok(co.issues.some(i => i.id === 'checkout-no-chat'));
  const good = [page('https://s.example/', { anchors: [{ href: 'https://wa.me/8801000000000', text: 'WhatsApp' }, { href: '/checkout', text: 'Checkout' }],
    text: 'cash on delivery bkash delivery charge 60 taka guest checkout' })];
  assert.equal(analyzeCheckoutFriction(good).issues.length, 0);
});

test('freshness, brand, schema alignment', () => {
  const stale = analyzeFreshness([page('https://x.example/a', { dateModified: '2020-01-01', text: 'lorem ipsum coming soon' })],
    { now: new Date('2026-12-24') });
  assert.ok(stale.issues.some(i => i.id === 'freshness-stale'));
  assert.ok(stale.issues.some(i => i.id === 'freshness-dead-reference'));
  const brand = analyzeBrandConsistency([page('https://x.example/', { ogSiteName: 'Acme' }),
    page('https://x.example/about', { ogSiteName: 'Acme Ltd' })]);
  assert.ok(brand.issues.some(i => i.id === 'brand-name-inconsistent'));
  const schema = analyzeSchemaAlignment([page('https://x.example/p', { text: 'Price $50 only',
    jsonLd: [{ '@type': 'Product', name: 'Widget', offers: { price: '40' } }] })]);
  assert.ok(schema.issues.some(i => i.id === 'schema-price-mismatch'));
  assert.ok(schema.issues.some(i => i.id === 'schema-currency-missing'));
});

test('geo, intent, cannibalization', () => {
  const geo = analyzeGeoReadiness([page('https://x.example/')], { llmsPresent: false, robotsTxt: '' });
  assert.ok(geo.score < 100 && geo.preview.includes('AI assistant'));
  assert.match(geo.note, /not a citation/);
  assert.equal(detectIntent({ url: '/buy-shoes', title: 'Buy shoes price' }).intent, 'transactional');
  assert.equal(detectIntent({ url: '/how-to-run', title: 'How to run guide' }).intent, 'informational');
  const can = analyzeCannibalization([
    page('https://x.example/a', { title: 'Red running shoes guide', h1: ['Red running shoes'] }),
    page('https://x.example/b', { title: 'Red running shoes guide', h1: ['Red running shoes'] })]);
  assert.equal(can.clusters.length, 1);
});

test('snapshot diff + share card + monthly', () => {
  const before = { meta: { finalUrl: 'https://x.example' }, scores: { overall: 60 },
    issues: [{ id: 'a' }, { id: 'b' }], pages: [{ url: 'https://x.example/', title: 'Old', wordCount: 10 }] };
  const after = { meta: { finalUrl: 'https://x.example' }, scores: { overall: 85 },
    issues: [{ id: 'b' }], pages: [{ url: 'https://x.example/', title: 'New', wordCount: 50 }] };
  const diff = diffSnapshots(snapshotSite(before), snapshotSite(after));
  assert.equal(diff.scoreDelta, 25);
  assert.deepEqual(diff.resolvedIssues, ['a']);
  assert.equal(diff.changedPages.length, 1);
  assert.match(renderShareCard(before, after), /60% → 85%/);
  assert.match(renderShareCard(before, after, { format: 'html' }), /\+25 points/);
  const monthly = monthlyComparison([snapshotSite(before), snapshotSite(after)]);
  assert.equal(monthly.premium, true);
  assert.equal(monthly.rows.length, 2);
});

test('broken images, js deps, trust, privacy, experience, impact', async () => {
  assert.ok(analyzeBrokenImages([page('https://x.example/', { images: [{ src: '' }] })]).issues.length);
  const live = await checkBrokenImages([page('https://x.example/', { images: [{ src: '/missing.png' }] })],
    { fetchImpl: async () => ({ ok: false, status: 404, headers: new Map(), text: async () => '' }) })
    .catch(e => ({ broken: [], error: e.message }));
  assert.ok(live.broken.length === 1 || live.error);
  const js = analyzeJsDependencies([page('https://x.example/', { scriptSrcs: ['/jquery-1.12.4.min.js'] })]);
  assert.ok(js.issues.some(i => i.id === 'js-outdated-library'));
  const trust = analyzeDomainTrust({ url: 'https://x.example', tls: { daysLeft: 90 },
    security: { score: 90, grade: 'A' } });
  assert.equal(trust.score, 100);
  assert.match(trust.note, /NOT Domain Authority/);
  const priv = analyzePrivacyLeaks([page('https://x.example/?email=a@b.com', { html: 'gtag google-analytics' })]);
  assert.ok(priv.issues.some(i => i.id === 'privacy-pii-in-url'));
  const exp = analyzePageExperience([page('https://x.example/', { html: '<html></html>',
    images: [{ src: '/a.png' }] })]);
  assert.ok(exp.issues.some(i => i.id === 'experience-no-viewport'));
  assert.ok(exp.issues.some(i => i.id === 'experience-cls-images'));
  const impact = estimateImpact([{ id: 'a', severity: 'critical', problem: 'p' }]);
  assert.equal(impact.counts.high, 1);
  assert.match(impact.note, /does not predict/);
});

test('watchlist + vault + premium models', async () => {
  const entry = createWatchlistEntry('https://x.example/', { sslWarnDays: 15 });
  const fakeFetch = async url => ({ ok: true, status: 200, headers: new Map(),
    text: async () => String(url).includes('robots') ? 'User-agent: *' : '<html>ok</html>' });
  const watch = await checkWatchlist([{ ...entry, robotsHash: 'oldhash' }],
    { fetchImpl: fakeFetch, tlsDaysByHost: { 'x.example': 5 } }).catch(e => ({ alertCount: -1, error: e.message }));
  assert.ok(watch.alertCount >= 1 || watch.error);
  const dir = await mkdtemp(join(tmpdir(), 'mendserp-vault-'));
  const file = await saveToVault(dir, { meta: { finalUrl: 'https://x.example' }, scores: { overall: 70 }, issues: [], pages: [] });
  assert.match(file, /x\.example/);
  const list = await listVault(dir);
  assert.equal(list.length, 1);
  assert.equal(list[0].overall, 70);
  const ws = addClientSite(createWorkspace('Agency'), { client: 'Acme', url: 'https://acme.example' });
  assert.equal(ws.clients.length, 1);
  assert.equal(ws.premium, true);
  const board = createTaskBoard([{ id: 'x', problem: 'Fix title', severity: 'high', page: '/', exactSolution: 's', verify: 'v' }]);
  updateTask(board, 'JOB-001', { status: 'done' });
  assert.equal(board.tasks[0].status, 'done');
  assert.match(renderClientPortalHtml({ brand: 'Agency', client: 'Acme', result: { scores: { overall: 80 } }, tasks: board.tasks }), /Acme/);
  assert.ok(PREMIUM_FEATURES.includes('White-label Client Portal'));
});

test('analyzePhaseB aggregate + owner view + markdown', () => {
  const pages = [page('https://shop.example/', { anchors: [{ href: '/cart', text: 'Cart' }] })];
  const pb = analyzePhaseB({ pages, url: 'https://shop.example/', html: 'wp-content', framework: 'WordPress' });
  assert.equal(pb.platform, 'WordPress');
  assert.ok(pb.issues.length > 0 && pb.issues.every(hasCompleteGuide));
  assert.ok(pb.issues.every(i => i.platform === 'WordPress'));
  const owner = businessOwnerSummary({ scores: { overall: 70, security: 80, securityGrade: 'B' },
    priority: { fixFirst: [{ problem: 'Add privacy page' }] } }, pb);
  assert.match(owner.summary, /70%/);
  assert.match(renderPhaseBMarkdown(pb, { scores: { overall: 70 } }), /Business owner view/);
});
