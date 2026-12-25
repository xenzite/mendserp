// Mendserp Phase B (v2.2): Gemini + ChatGPT advice functions.
// Free core stays strong; premium items are local data models labelled
// premium in docs, NOT gated in the open-source core.
// Honesty: public/observed evidence only. No invented traffic, volume,
// rank, backlinks, DA/DR, or numeric uplift. Impact is qualitative.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { enrichIssueGuide, enrichIssueGuides } from './guide.mjs';
import { escapeHtml, safeFetch } from './seo.mjs';

export const PHASE_B_VERSION = '2.3.0';
const issue = (id, severity, page, problem, evidence, why, solution, steps, verify, code) =>
  enrichIssueGuide({ id, severity, page, url: page, problem, evidence, why,
    exactSolution: solution, solution: code || solution, steps, verify,
    ...(code ? { codeExample: { language: 'html', code } } : {}) });
const txt = p => String(p?.text || p?.bodyText || '');
const htmlOf = p => String(p?.html || '');
const anchorsOf = p => p?.anchors || [];
const hrefText = p => anchorsOf(p).map(a => `${a.href || ''} ${a.text || ''}`).join('\n');
const allText = pages => pages.map(p => `${p.title || ''} ${(p.h1 || []).join(' ')} ${txt(p)}`).join('\n');
const hash = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

// ------------------------------------------------ platform fix guides
export function detectPlatform(html = '', headers = {}) {
  const h = String(html), server = String(headers.server || headers['x-powered-by'] || '');
  if (/wp-content|wp-includes|wordpress/i.test(h)) return 'WordPress';
  if (/cdn\.shopify\.com|Shopify\.theme|shopify/i.test(h)) return 'Shopify';
  if (/_next\/static|__NEXT_DATA__/i.test(h)) return 'Next.js';
  if (/_nuxt\/|__NUXT__/i.test(h)) return 'Nuxt';
  if (/astro-island|_astro\//i.test(h)) return 'Astro';
  if (/hugo/i.test(h + server)) return 'Hugo';
  return 'Plain HTML';
}
const PLATFORM_GUIDES = {
  'WordPress': { where: 'WP Admin → your SEO plugin (Rank Math/Yoast) or Customizer; theme files only via a child theme',
    steps: ['Open WP Admin and edit the page (or the SEO plugin settings for site-wide items).', 'Apply the change in the plugin/theme field named in the solution — do not edit parent-theme files.', 'Save, purge page/CDN cache (plugin → Clear cache).'],
    code: '<!-- WordPress: set this in Rank Math/Yoast or the Customizer, not in parent-theme files. -->' },
  'Shopify': { where: 'Shopify Admin → Online Store → Themes → Customize / Edit code (duplicate theme first)',
    steps: ['Duplicate the live theme first (Online Store → Themes → … → Duplicate).', 'Make the change in Customize or in the duplicated theme code (layout/theme.liquid or the section).', 'Preview, then publish the duplicated theme.'],
    code: '{% comment %} Shopify: edit a duplicated theme, preview, then publish. {% endcomment %}' },
  'Next.js': { where: 'app/layout.tsx or the route segment (metadata export / generateMetadata)',
    steps: ['Open the route file for this page (app/…/page.tsx) or app/layout.tsx for site-wide items.', 'Set it in the `metadata` export (title/description/alternates.canonical/openGraph) — never hard-code a copied canonical for every page.', 'Build, deploy, and view-source on the live URL.'],
    code: "export const metadata = { title: '[real title]', description: '[real description]', alternates: { canonical: '[this page URL]' } };" },
  'Plain HTML': { where: 'the .html file for this page (or your shared header template/include)',
    steps: ['Open the HTML file (or shared header include) for this page.', 'Apply the exact tag/text from the solution inside <head> or the named section.', 'Upload/deploy and hard-refresh the live page.'],
    code: '<!-- Plain HTML: paste the fix in this page\'s <head> / named section, then deploy. -->' },
};
PLATFORM_GUIDES.Nuxt = PLATFORM_GUIDES['Next.js'];
PLATFORM_GUIDES.Astro = PLATFORM_GUIDES['Plain HTML'];
PLATFORM_GUIDES.Hugo = PLATFORM_GUIDES['Plain HTML'];
export function platformFixGuide(platform = 'Plain HTML') {
  const g = PLATFORM_GUIDES[platform] || PLATFORM_GUIDES['Plain HTML'];
  return { platform, where: g.where, steps: g.steps, codeExample: g.code };
}
/** Attach platform-specific where/how to every issue (guide stays complete). */
export function attachPlatformGuides(issues = [], platform = 'Plain HTML') {
  const g = platformFixGuide(platform);
  for (const i of issues) {
    i.platform = platform;
    i.platformGuide = g;
    if (!String(i.exactSolution || '').includes(platform))
      i.exactSolution = `${i.exactSolution} On ${platform}: ${g.where}.`;
    i.beginnerSteps = [...(i.beginnerSteps || []), ...g.steps.map(s => `[${platform}] ${s}`)];
    i.steps = i.beginnerSteps;
    if (i.guide) { i.guide.exactSolution = i.exactSolution; i.guide.beginnerSteps = i.beginnerSteps; }
  }
  return issues;
}

// ------------------------------------------------ trust pages
const TRUST = [
  ['privacy', /privacy/i, 'Privacy Policy'], ['terms', /terms|conditions/i, 'Terms'],
  ['contact', /contact/i, 'Contact'], ['refund', /refund|return/i, 'Refund/Returns'],
  ['shipping', /shipping|delivery/i, 'Shipping/Delivery'], ['about', /about/i, 'About/Author'],
];
export function analyzeTrustPages(pages = [], baseUrl = '') {
  const hay = pages.map(p => `${p.url}\n${hrefText(p)}`).join('\n');
  const isShop = /cart|checkout|product|shop|price|order/i.test(hay + allText(pages).slice(0, 4000));
  const found = {}, issues = [];
  for (const [key, re, label] of TRUST) {
    found[key] = re.test(hay);
    const needed = ['privacy', 'terms', 'contact', 'about'].includes(key) || isShop;
    if (needed && !found[key]) issues.push(issue(`trust-${key}-missing`, key === 'privacy' || key === 'contact' ? 'high' : 'medium',
      baseUrl || pages[0]?.url || '/', `Trust page missing: no ${label} page/link found in crawled pages`,
      `No crawled URL or anchor matched ${label}`, `${label} is a basic trust/E-E-A-T and (for shops) buyer-confidence signal; ad/payment reviewers look for it.`,
      `Publish a real ${label} page with your own accurate details and link it in the footer of every page.`,
      [`Write the ${label} page with real details only (no copied template facts).`, 'Link it from the site footer.', 'Add it to the sitemap.'],
      `Re-run Mendserp; trust checker finds the ${label} link.`,
      `<a href="/${key}">${label}</a> <!-- footer, every page -->`));
  }
  const score = Math.round(100 * Object.values(found).filter(Boolean).length / TRUST.length);
  return { kind: 'trust-pages', score, found, isShop, issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ checkout / WhatsApp friction
export function analyzeCheckoutFriction(pages = [], baseUrl = '') {
  const hay = pages.map(p => `${p.url}\n${hrefText(p)}\n${htmlOf(p)}`).join('\n');
  const text = allText(pages);
  const signals = {
    whatsapp: /wa\.me|api\.whatsapp|whatsapp/i.test(hay),
    messenger: /m\.me\/|messenger/i.test(hay),
    checkout: /checkout/i.test(hay), cart: /\bcart\b|add to cart/i.test(hay + text),
    guestCheckout: /guest checkout|checkout as guest|no account needed/i.test(text),
    forcedAccount: /create (an )?account to (order|checkout)|login required to order/i.test(text),
    paymentMethods: /bkash|nagad|rocket|cash on delivery|\bcod\b|visa|mastercard|paypal|stripe/i.test(text),
    deliveryInfo: /delivery (charge|fee|time)|shipping (charge|cost)/i.test(text),
  };
  const isShop = signals.cart || signals.checkout || /product|shop/i.test(hay);
  const issues = [], page = baseUrl || pages[0]?.url || '/';
  if (isShop && !signals.whatsapp && !signals.messenger) issues.push(issue('checkout-no-chat', 'medium', page,
    'Shop has no WhatsApp/Messenger contact link', 'No wa.me / m.me link in crawled pages',
    'Many buyers (especially in Bangladesh) ask before ordering; no chat path loses orders.',
    'Add a WhatsApp click-to-chat link with your real number in the footer/product pages.',
    ['Use your real business number in international format.', 'Add the wa.me link with a prefilled message.', 'Test it on a phone.'],
    'Tapping the link opens WhatsApp chat to your number.',
    '<a href="https://wa.me/[8801XXXXXXXXX]?text=Hello%2C%20I%20want%20to%20order">Order on WhatsApp</a>'));
  if (isShop && signals.forcedAccount && !signals.guestCheckout) issues.push(issue('checkout-forced-account', 'high', page,
    'Checkout appears to force account creation', 'Page text requires an account to order; no guest option found',
    'Forced registration is a top checkout-abandonment cause.',
    'Allow guest checkout; offer account creation after the order.',
    ['Enable guest checkout in your platform settings.', 'Keep only name/phone/address fields required.', 'Test a full guest order.'],
    'A new visitor can complete an order without registering.'));
  if (isShop && !signals.paymentMethods) issues.push(issue('checkout-payment-unclear', 'medium', page,
    'Payment methods not stated on crawled pages', 'No bKash/Nagad/COD/card mention found',
    'Buyers abandon when they cannot see how they can pay.',
    'State accepted payment methods (your real ones) on product/checkout pages.',
    ['List only methods you actually accept.', 'Put them near the order button and in the footer.'],
    'Re-run Mendserp; payment methods are detected.'));
  if (isShop && !signals.deliveryInfo) issues.push(issue('checkout-delivery-unclear', 'low', page,
    'Delivery charge/time not stated', 'No delivery charge/time text found',
    'Surprise delivery costs at checkout cause abandonment.',
    'Show delivery charge and estimated time before checkout.',
    ['Add your real delivery charge/time near price/checkout.'],
    'Re-run Mendserp; delivery info detected.'));
  return { kind: 'checkout-friction', isShop, signals, issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ freshness / dead references
export function analyzeFreshness(pages = [], { now = new Date() } = {}) {
  const issues = [], rows = [];
  for (const p of pages) {
    const date = p.dateModified || p.datePublished;
    let ageDays = null;
    if (date && !Number.isNaN(Date.parse(date))) ageDays = Math.floor((now - new Date(date)) / 86400000);
    rows.push({ url: p.url, date: date || null, ageDays });
    if (ageDays != null && ageDays > 730) issues.push(issue('freshness-stale', 'low', p.url,
      `Content not updated in ${ageDays} days (${date})`, `${p.url} dateModified/published ${date}`,
      'Very old dates hurt trust and AI/search freshness for time-sensitive topics.',
      'Review the page, update what changed, and set a truthful dateModified only after a real update.',
      ['Check facts/prices/links on the page.', 'Update changed parts.', 'Set dateModified to today only if you really updated it.'],
      'Re-run Mendserp; age is recent and content matches the date.'));
    const dead = [];
    if (/lorem ipsum/i.test(txt(p) + htmlOf(p))) dead.push('lorem ipsum placeholder');
    if (/coming soon/i.test(txt(p))) dead.push('"coming soon" text');
    if (anchorsOf(p).some(a => a.href === '#' || /^javascript:void/i.test(a.href || ''))) dead.push('placeholder # links');
    const oldYear = (txt(p).match(/\b(20[0-1]\d)\b/g) || []).length;
    if (dead.length) issues.push(issue('freshness-dead-reference', 'medium', p.url,
      `Dead/placeholder reference on page: ${dead.join(', ')}`, `${p.url}: ${dead.join(', ')}`,
      'Placeholders look unfinished to visitors, search engines and AI assistants.',
      'Replace placeholders with real content/links or remove them.',
      ['Find each placeholder.', 'Replace with the real destination/content or delete it.'],
      'Re-run Mendserp; no dead-reference issue for this page.'));
    if (oldYear >= 3 && ageDays == null) rows[rows.length - 1].note = 'old years mentioned, no date metadata (inconclusive)';
  }
  return { kind: 'freshness', rows, issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ brand fact consistency
export function analyzeBrandConsistency(pages = []) {
  const names = new Set(), phones = new Set(), emails = new Set();
  for (const p of pages) {
    if (p.ogSiteName) names.add(p.ogSiteName.trim());
    for (const node of [].concat(p.jsonLd || [])) {
      const walk = x => { if (!x || typeof x !== 'object') return;
        if (/Organization|LocalBusiness|WebSite/i.test(String(x['@type'] || '')) && x.name) names.add(String(x.name).trim());
        if (x.telephone) phones.add(String(x.telephone).replace(/[\s-]/g, ''));
        if (x.email) emails.add(String(x.email).toLowerCase());
        Object.values(x).forEach(walk); };
      walk(node);
    }
    for (const m of txt(p).matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) emails.add(m[0].toLowerCase());
  }
  const issues = [], page = pages[0]?.url || '/';
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const distinctNames = [...new Map([...names].map(n => [norm(n), n])).values()];
  if (distinctNames.length > 1) issues.push(issue('brand-name-inconsistent', 'medium', page,
    `Brand name differs across pages/schema: ${distinctNames.join(' vs ')}`, distinctNames.join(' | '),
    'Inconsistent brand facts confuse search/AI entity understanding and look unprofessional.',
    'Pick one exact brand name and use it in og:site_name, Organization schema, titles and About page.',
    ['Decide the one correct spelling.', 'Update schema, og:site_name and About page to match exactly.'],
    'Re-run Mendserp; one brand name everywhere.'));
  if (phones.size > 1) issues.push(issue('brand-phone-inconsistent', 'low', page,
    `Multiple phone numbers in schema: ${[...phones].join(', ')}`, [...phones].join(' | '),
    'Conflicting NAP facts weaken local trust signals.',
    'Keep one primary phone in schema/footer; remove stale numbers.',
    ['Confirm the current number.', 'Update schema and footer everywhere.'],
    'Re-run Mendserp; one phone number.'));
  return { kind: 'brand-consistency', names: distinctNames, phones: [...phones], emails: [...emails],
    issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ payment/product schema alignment
export function analyzeSchemaAlignment(pages = []) {
  const issues = [], rows = [];
  for (const p of pages) {
    const products = [];
    const walk = x => { if (!x || typeof x !== 'object') return;
      if (/^Product$/i.test(String(x['@type'] || ''))) products.push(x);
      Object.values(x).forEach(walk); };
    [].concat(p.jsonLd || []).forEach(walk);
    for (const prod of products) {
      const offer = [].concat(prod.offers || [])[0] || {};
      const schemaPrice = offer.price != null ? String(offer.price) : null;
      const visible = (txt(p).match(/(?:৳|tk\.?|bdt|\$|usd)\s*([\d,]+(?:\.\d+)?)/i) || [])[1]?.replace(/,/g, '') || null;
      rows.push({ url: p.url, product: prod.name || null, schemaPrice, visiblePrice: visible,
        currency: offer.priceCurrency || null, availability: offer.availability || null });
      if (schemaPrice && visible && Number(schemaPrice) !== Number(visible)) issues.push(issue('schema-price-mismatch', 'high', p.url,
        `Product schema price (${schemaPrice}) != visible price (${visible})`, `${p.url} schema=${schemaPrice} visible=${visible}`,
        'Mismatched price schema can lose rich results and looks deceptive to reviewers.',
        'Make schema offers.price exactly match the visible price (same currency), generated from the same source.',
        ['Find where schema is generated.', 'Feed it the same price value shown to visitors.', 'Redeploy.'],
        'Re-run Mendserp; schema and visible prices match.',
        '{"@type":"Product","offers":{"@type":"Offer","price":"[visible price]","priceCurrency":"[BDT/USD]"}}'));
      if (schemaPrice && !offer.priceCurrency) issues.push(issue('schema-currency-missing', 'medium', p.url,
        'Product offer has price but no priceCurrency', `${p.url} price=${schemaPrice}`,
        'Rich-result parsers need the currency to show the price.',
        'Add priceCurrency (e.g. BDT or USD) matching your real pricing.',
        ['Add priceCurrency to the Offer.'],
        'Re-run Mendserp; currency present.'));
      const payText = /bkash|nagad|cash on delivery/i.test(txt(p));
      if (payText && !/paymentAccepted|acceptedPaymentMethod/i.test(JSON.stringify(prod))) rows[rows.length - 1].note = 'payment methods in text, not in schema (optional)';
    }
  }
  return { kind: 'schema-alignment', rows, issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ GEO / AI citation readiness
export function analyzeGeoReadiness(pages = [], { llmsPresent = false, robotsTxt = '' } = {}) {
  const home = pages[0] || {};
  const checks = [
    ['llms.txt present', !!llmsPresent, 'Publish /llms.txt listing your key pages (discovery aid, not a ranking factor).'],
    ['AI search bots not blocked', !/user-agent:\s*(gptbot|oai-searchbot|perplexitybot|claudebot)[\s\S]{0,80}disallow:\s*\//i.test(robotsTxt || ''), 'Allow AI search bots in robots.txt if you want AI citations.'],
    ['Direct-answer opening', (home.paragraphs?.[0] || txt(home)).split(/\s+/).length >= 25, 'Open key pages with a direct 40-60 word answer.'],
    ['Question headings', pages.some(p => (p.headings || []).some(h => /\?\s*$/.test(h.text || ''))), 'Add real question H2/H3s with concise answers.'],
    ['Author/date signals', pages.some(p => p.author || p.datePublished), 'Show author and published/updated dates.'],
    ['Structured data', pages.some(p => (p.schemaTypes || []).length), 'Add Organization/Article/Product schema with real facts.'],
    ['Lists/tables for extraction', pages.some(p => /<(ul|ol|table)\b/i.test(htmlOf(p))), 'Use lists/tables for steps, prices and comparisons.'],
  ];
  const score = Math.round(100 * checks.filter(c => c[1]).length / checks.length);
  const issues = checks.filter(c => !c[1]).map(([name, , fix]) => issue('geo-readiness', 'low', home.url || '/',
    `AI citation readiness gap: ${name}`, `Check failed: ${name}`,
    'AI assistants cite pages they can parse and trust; readiness only — never a citation guarantee.',
    fix, ['Apply the fix on key pages first.', 'Keep facts real and consistent.'],
    'Re-run Mendserp; GEO readiness score rises.'));
  return { kind: 'geo-readiness', score, checks: checks.map(([name, pass]) => ({ name, pass })),
    preview: `An AI assistant would see: title "${home.title || '(none)'}", ${pages.length} crawled page(s), schema types [${[...new Set(pages.flatMap(p => p.schemaTypes || []))].join(', ') || 'none'}], llms.txt ${llmsPresent ? 'present' : 'missing'}.`,
    note: 'Readiness preview only — not a citation/ranking guarantee.', issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ intent / cannibalization
const INTENT_RULES = [
  ['transactional', /\b(buy|order|price|shop|checkout|discount|offer|book|hire|near me price)\b/i],
  ['commercial', /\b(best|top|review|vs|compare|alternative|cheap|deals?)\b/i],
  ['local', /\b(near me|in dhaka|in bangladesh|address|directions|opening hours)\b/i],
  ['navigational', /\b(login|sign in|dashboard|official site|contact us)\b/i],
  ['informational', /\b(how|what|why|guide|tutorial|tips|meaning|explained)\b/i],
];
export function detectIntent(page = {}) {
  const hay = `${page.url || ''} ${page.title || ''} ${(page.h1 || []).join(' ')}`;
  for (const [intent, re] of INTENT_RULES) if (re.test(hay)) return { intent, evidence: hay.trim().slice(0, 160) };
  return { intent: 'informational', evidence: 'no transactional/commercial/local signal in URL/title/H1 (default, low confidence)' };
}
export function analyzeIntents(pages = []) {
  const rows = pages.map(p => ({ url: p.url, ...detectIntent(p) }));
  const counts = {}; for (const r of rows) counts[r.intent] = (counts[r.intent] || 0) + 1;
  return { kind: 'search-intent', rows, counts, issues: [],
    note: 'Intent is inferred from URL/title/H1 wording only — not search-volume data.' };
}
const STOP = new Set('the a an and or of to in for on with your you our is are best top'.split(' '));
const tokens = s => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
export function analyzeCannibalization(pages = []) {
  const issues = [], clusters = [];
  for (let i = 0; i < pages.length; i++) for (let j = i + 1; j < pages.length; j++) {
    const a = tokens(`${pages[i].title} ${(pages[i].h1 || []).join(' ')}`);
    const b = tokens(`${pages[j].title} ${(pages[j].h1 || []).join(' ')}`);
    if (!a.size || !b.size) continue;
    const inter = [...a].filter(w => b.has(w)).length;
    const sim = inter / Math.min(a.size, b.size);
    if (sim >= 0.8) {
      clusters.push({ pages: [pages[i].url, pages[j].url], similarity: Math.round(sim * 100) });
      issues.push(issue('content-cannibalization', 'medium', pages[i].url,
        `Possible cannibalization: ${pages[i].url} and ${pages[j].url} target the same topic (${Math.round(sim * 100)}% title/H1 overlap)`,
        `"${pages[i].title}" vs "${pages[j].title}"`,
        'Two pages chasing one query split signals; engines pick one unpredictably.',
        'Differentiate intent (one page per intent), merge, or canonicalize the weaker page to the stronger.',
        ['Decide which page should win this topic.', 'Rewrite the other for a different intent, merge them, or canonicalize.', 'Update internal links to the winner.'],
        'Re-run Mendserp; the pair no longer clusters.'));
    }
  }
  return { kind: 'cannibalization', clusters, issues: enrichIssueGuides(issues) };
}

// ------------------------------------------------ change detector / snapshots
export function snapshotSite(result = {}) {
  const pages = result.pages || [];
  return { kind: 'mendserp-snapshot', version: PHASE_B_VERSION,
    target: result.meta?.finalUrl || result.target || null,
    takenAt: result.meta?.crawledAt || new Date().toISOString(),
    scores: result.scores || { overall: result.score ?? null },
    issueIds: [...new Set((result.issues || []).map(i => i.id))].sort(),
    pages: pages.map(p => ({ url: p.url, title: p.title || null, status: p.status ?? null,
      fingerprint: hash(`${p.title || ''}|${p.description || ''}|${(p.h1 || []).join(',')}|${p.wordCount ?? ''}`) })),
    robotsHash: result.siteFiles?.robots ? hash(JSON.stringify(result.siteFiles.robots)) : null };
}
export function diffSnapshots(before = {}, after = {}) {
  const bIds = new Set(before.issueIds || []), aIds = new Set(after.issueIds || []);
  const bPages = new Map((before.pages || []).map(p => [p.url, p]));
  const changed = [], added = [], removed = [];
  for (const p of after.pages || []) {
    const old = bPages.get(p.url);
    if (!old) added.push(p.url);
    else if (old.fingerprint !== p.fingerprint) changed.push({ url: p.url, titleBefore: old.title, titleAfter: p.title });
  }
  for (const url of bPages.keys()) if (!(after.pages || []).some(p => p.url === url)) removed.push(url);
  const scoreDelta = (after.scores?.overall ?? null) != null && (before.scores?.overall ?? null) != null
    ? after.scores.overall - before.scores.overall : null;
  return { kind: 'change-detector', scoreBefore: before.scores?.overall ?? null,
    scoreAfter: after.scores?.overall ?? null, scoreDelta,
    resolvedIssues: [...bIds].filter(id => !aIds.has(id)),
    newIssues: [...aIds].filter(id => !bIds.has(id)),
    changedPages: changed, addedPages: added, removedPages: removed,
    note: 'Fingerprint = title/description/H1/word-count hash of crawled pages. Observed change only.' };
}

// ------------------------------------------------ broken images / JS deps
export function analyzeBrokenImages(pages = []) {
  const issues = [], rows = [];
  for (const p of pages) for (const img of p.images || []) {
    const src = typeof img === 'string' ? img : img.src;
    if (!src || src === '#') { rows.push({ page: p.url, src: src || '(empty)', problem: 'empty src' });
      issues.push(issue('broken-image', 'medium', p.url, `Image with empty/missing src on ${p.url}`,
        'img tag without a usable src', 'Broken images hurt trust, layout and image search.',
        'Set a real image URL or remove the img tag.', ['Fix or remove the img tag.'],
        'Re-run Mendserp; no broken-image issue.')); }
  }
  return { kind: 'broken-images', rows, issues: enrichIssueGuides(issues),
    note: 'Static check. Use checkBrokenImages() / audit for live HTTP status of image URLs.' };
}
export async function checkBrokenImages(pages = [], { fetchImpl = globalThis.fetch, allowPrivate = false, lookupImpl = null, limit = 50 } = {}) {
  const urls = [...new Set(pages.flatMap(p => (p.images || []).map(img => {
    try { return new URL(typeof img === 'string' ? img : img.src, p.url).href; } catch { return null; }
  }).filter(u => u && /^https?:/.test(u))))].slice(0, limit);
  const broken = [];
  for (const u of urls) {
    const r = await safeFetch(u, { fetchImpl, allowPrivate, lookupImpl, maxBytes: 16384, timeoutMs: 8000 });
    if (!r.ok && !r.blocked) broken.push({ url: u, status: r.status, error: r.error || `HTTP ${r.status}` });
  }
  const issues = broken.map(b => issue('broken-image', 'medium', b.url,
    `Broken image (HTTP ${b.status ?? 'error'}): ${b.url}`, b.error,
    'Broken images hurt trust, layout and image search.',
    'Replace with a working image URL or remove the img tag.',
    ['Upload/fix the image file.', 'Update the src.', 'Deploy.'],
    `curl -I ${b.url} returns 200.`));
  return { kind: 'broken-images-live', checked: urls.length, broken, issues: enrichIssueGuides(issues) };
}
const LIBS = [[/jquery[-.](\d+\.\d+\.\d+)/i, 'jQuery'], [/bootstrap[-.](\d+\.\d+\.\d+)/i, 'Bootstrap'],
  [/react[-.](\d+\.\d+\.\d+)/i, 'React'], [/vue[-.](\d+\.\d+\.\d+)/i, 'Vue'],
  [/angular[-.](\d+\.\d+\.\d+)/i, 'Angular'], [/lodash[-.](\d+\.\d+\.\d+)/i, 'Lodash']];
export function analyzeJsDependencies(pages = []) {
  const srcs = [...new Set(pages.flatMap(p => p.scriptSrcs ||
    [...htmlOf(p).matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m => m[1])))];
  const libs = [], issues = [], page = pages[0]?.url || '/';
  for (const src of srcs) for (const [re, name] of LIBS) {
    const m = src.match(re); if (m) libs.push({ name, version: m[1], src });
  }
  for (const lib of libs) {
    const major = Number(lib.version.split('.')[0]);
    if ((lib.name === 'jQuery' && major < 3) || (lib.name === 'Angular' && major < 14) || (lib.name === 'Bootstrap' && major < 5))
      issues.push(issue('js-outdated-library', 'medium', page,
        `Outdated JS library: ${lib.name} ${lib.version}`, lib.src,
        'Old libraries carry known vulnerabilities and bloat; check the vendor advisory for your exact version.',
        `Upgrade ${lib.name} to a currently supported release and re-test.`,
        ['Check the vendor changelog/advisory.', 'Upgrade in staging.', 'Test key flows.', 'Deploy.'],
        'Re-run Mendserp; library version is current.'));
  }
  const thirdParty = srcs.filter(s => /^https?:\/\//i.test(s) &&
    (() => { try { return new URL(s).origin !== new URL(page).origin; } catch { return false; } })());
  if (srcs.length > 25) issues.push(issue('js-too-many-scripts', 'low', page,
    `${srcs.length} script files on crawled pages`, srcs.slice(0, 8).join(', '),
    'Many scripts slow loading and interaction (INP risk).',
    'Bundle/defer/remove unused scripts; load non-critical ones async/defer.',
    ['List scripts and remove unused ones.', 'Add defer to non-critical scripts.'],
    'Re-run Mendserp; script count drops.'));
  return { kind: 'js-dependencies', scripts: srcs.length, thirdParty: thirdParty.length, libs,
    issues: enrichIssueGuides(issues),
    note: 'Versions parsed from file names only; bundled/minified code without versioned names is inconclusive.' };
}

// ------------------------------------------------ domain trust / privacy / page experience
export function analyzeDomainTrust({ url = '', tls = null, security = null, trust = null, brand = null } = {}) {
  const signals = [
    ['HTTPS', /^https:/i.test(url), url || 'unknown'],
    ['TLS valid >30 days', tls?.daysLeft == null ? null : tls.daysLeft > 30, tls?.daysLeft == null ? 'not measured' : `${tls.daysLeft} days left`],
    ['Security grade B or better', security?.score == null ? null : security.score >= 80, security ? `${security.grade} (${security.score})` : 'not measured'],
    ['Trust pages present', trust ? trust.score >= 66 : null, trust ? `${trust.score}% of trust pages found` : 'not measured'],
    ['Consistent brand name', brand ? brand.names.length <= 1 : null, brand ? (brand.names.join(', ') || 'none found') : 'not measured'],
  ].map(([name, pass, evidence]) => ({ name, status: pass == null ? 'inconclusive' : pass ? 'pass' : 'fail', evidence }));
  const measured = signals.filter(s => s.status !== 'inconclusive');
  const score = measured.length ? Math.round(100 * measured.filter(s => s.status === 'pass').length / measured.length) : null;
  return { kind: 'domain-trust', score, signals,
    note: 'Signal-by-signal observed trust checklist. This is NOT Domain Authority/DR and uses no backlink index.' };
}
const TRACKERS = [/google-analytics|gtag|googletagmanager/i, /connect\.facebook\.net|fbq\(/i,
  /hotjar/i, /clarity\.ms/i, /mixpanel/i, /segment\.com|analytics\.js/i, /tiktok.*pixel|ttq\./i,
  /snapchat.*pixel/i, /fingerprint/i, /fullstory/i, /mouseflow/i];
export function analyzePrivacyLeaks(pages = []) {
  const hay = pages.map(p => htmlOf(p) + txt(p)).join('\n');
  const trackers = TRACKERS.filter(re => re.test(hay)).length;
  const issues = [], page = pages[0]?.url || '/';
  const piiParams = pages.filter(p => /[?&](email|phone|name|address|nid|password|token)=/i.test(p.url || ''));
  if (piiParams.length) issues.push(issue('privacy-pii-in-url', 'high', piiParams[0].url,
    'Personal data appears in URL parameters', piiParams.map(p => p.url).join(', '),
    'URLs leak into logs, analytics, referrers and browser history.',
    'Move personal data to POST bodies / server sessions; never put it in URLs.',
    ['Find the form/link generating these URLs.', 'Switch to POST.', 'Purge logs/analytics copies where possible.'],
    'Re-run Mendserp; no PII parameters in crawled URLs.'));
  if (trackers >= 4) issues.push(issue('privacy-many-trackers', 'low', page,
    `${trackers} tracker/analytics patterns detected`, 'Multiple third-party tracking scripts in page HTML',
    'Heavy tracking slows pages and needs honest privacy disclosure/consent where required.',
    'Remove unused trackers, disclose the rest in your Privacy Policy, add consent where the law requires it.',
    ['Inventory each tracker and its purpose.', 'Remove unused ones.', 'Update Privacy Policy.'],
    'Re-run Mendserp; tracker count drops.'));
  if (trackers > 0 && !/privacy/i.test(pages.map(p => hrefText(p)).join('\n')))
    issues.push(issue('privacy-tracker-no-policy', 'medium', page,
      'Trackers present but no Privacy Policy link found', `${trackers} tracker pattern(s), no privacy link`,
      'Collecting analytics without a privacy policy breaks trust and may break law/policy.',
      'Publish a Privacy Policy naming your analytics/tools and link it in the footer.',
      ['Write the policy with real tools listed.', 'Link in footer.'],
      'Re-run Mendserp; privacy link found.'));
  return { kind: 'privacy-leaks', trackers, piiUrls: piiParams.map(p => p.url), issues: enrichIssueGuides(issues),
    note: 'Pattern detection on served HTML only; consent-mode behaviour needs a browser check.' };
}
export function analyzePageExperience(pages = []) {
  const issues = [], page = pages[0]?.url || '/';
  const noDims = pages.flatMap(p => (p.images || []).filter(img => typeof img === 'object' && (!img.width || !img.height)));
  const noViewport = pages.some(p => p.html && !/name=["']viewport/i.test(p.html));
  const heroNoPriority = pages.some(p => (p.images || []).length && !(p.images || []).some(img => img.fetchpriority === 'high') && !(p.preloads || []).some(x => x.as === 'image'));
  if (noViewport) issues.push(issue('experience-no-viewport', 'high', page,
    'Missing viewport meta (mobile layout broken)', 'No <meta name="viewport"> in served HTML',
    'Without it phones render a zoomed-out desktop page; mobile usability fails.',
    'Add the viewport meta tag to every page head.',
    ['Add the tag to the shared header/template.', 'Deploy and test on a phone.'],
    'Re-run Mendserp; viewport present.',
    '<meta name="viewport" content="width=device-width, initial-scale=1">'));
  if (noDims.length) issues.push(issue('experience-cls-images', 'medium', page,
    `${noDims.length} image(s) without width/height (layout-shift / CLS risk)`,
    noDims.slice(0, 5).map(i => i.src).join(', '),
    'Images without dimensions make content jump while loading (CLS).',
    'Add real width/height attributes (or aspect-ratio CSS) to every img.',
    ['Measure each image.', 'Add width/height attributes.', 'Deploy.'],
    'Re-run Mendserp; images have dimensions.',
    '<img src="[image]" width="[real width]" height="[real height]" alt="[real alt]">'));
  if (heroNoPriority) issues.push(issue('experience-lcp-priority', 'low', page,
    'Hero/LCP image has no fetchpriority=high or preload', 'First images found, none prioritized',
    'The largest visible image usually decides LCP; prioritizing it loads it sooner.',
    'Add fetchpriority="high" to the hero image only (and preload it if it is CSS/background).',
    ['Identify the hero image.', 'Add fetchpriority="high".', 'Keep other images lazy.'],
    'Re-run Mendserp / PageSpeed lab; LCP image prioritized.',
    '<img src="[hero]" fetchpriority="high" alt="[real alt]">'));
  const score = Math.max(0, 100 - issues.length * 20);
  return { kind: 'page-experience', score, issues: enrichIssueGuides(issues),
    note: 'Static served-HTML signals (viewport/CLS/LCP priority). Lab/field CWV needs Chrome/PSI (intel cwv).' };
}

// ------------------------------------------------ impact estimator (qualitative)
export function estimateImpact(issues = []) {
  const buckets = { high: [], medium: [], low: [] };
  for (const i of issues) {
    const sev = String(i.severity || 'medium').toLowerCase();
    const bucket = ['critical', 'high', 'error'].includes(sev) ? 'high' : sev === 'low' || sev === 'info' ? 'low' : 'medium';
    buckets[bucket].push({ id: i.id, problem: i.problem,
      expected: bucket === 'high' ? 'Fixing this removes a likely blocker for indexing/trust/conversion.'
        : bucket === 'medium' ? 'Fixing this should improve clarity/trust for visitors and crawlers.'
        : 'Small polish; fix when convenient.' });
  }
  return { kind: 'impact-estimator', buckets,
    counts: { high: buckets.high.length, medium: buckets.medium.length, low: buckets.low.length },
    note: 'Qualitative only. Mendserp does not predict traffic, ranking or revenue numbers.' };
}

// ------------------------------------------------ business owner view
export function businessOwnerSummary(result = {}, phaseB = null) {
  const s = result.scores || {};
  const fixFirst = result.priority?.fixFirst || [];
  const lines = [
    `Your website score: ${s.overall ?? '—'}% (security ${s.security ?? '—'}${s.securityGrade ? ' grade ' + s.securityGrade : ''}).`,
    fixFirst.length ? `Most important fix: ${fixFirst[0].problem}` : 'No urgent fixes found.',
    phaseB?.trust ? `Trust pages: ${phaseB.trust.score}% present.` : '',
    phaseB?.checkout?.isShop ? `Shop contact: WhatsApp ${phaseB.checkout.signals.whatsapp ? 'yes' : 'NO — add it'}, payment methods ${phaseB.checkout.signals.paymentMethods ? 'stated' : 'not stated'}.` : '',
    'Fix the list top-down, then re-run Mendserp to prove the improvement. A score is a checklist, not a ranking promise.',
  ].filter(Boolean);
  return { kind: 'business-owner-view', summary: lines.join(' '), lines };
}

// ------------------------------------------------ before/after share card
export function renderShareCard(before = {}, after = {}, { format = 'svg', brand = 'Mendserp' } = {}) {
  const b = before.scores?.overall ?? before.score ?? null;
  const a = after.scores?.overall ?? after.score ?? null;
  const delta = a != null && b != null ? a - b : null;
  const target = after.meta?.finalUrl || after.target || before.target || '';
  const resolved = diffSnapshots(snapshotSite(before), snapshotSite(after)).resolvedIssues.length;
  if (format === 'html') return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(brand)} before/after</title></head><body style="font-family:system-ui;background:#1e023f;color:#fff;display:grid;place-items:center;min-height:100vh"><div style="text-align:center"><h1>${escapeHtml(target)}</h1><p style="font-size:3rem">${b ?? '—'}% → ${a ?? '—'}%</p><p>${delta != null ? (delta >= 0 ? '+' : '') + delta + ' points' : ''} · ${resolved} issue type(s) resolved</p><p>Audited with ${escapeHtml(brand)} — checklist score, not a ranking guarantee.</p></div></body></html>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#1e023f"/><text x="600" y="150" fill="#f5f4fc" font-family="sans-serif" font-size="44" text-anchor="middle">${escapeHtml(target)}</text><text x="600" y="330" fill="#ffffff" font-family="sans-serif" font-size="120" font-weight="bold" text-anchor="middle">${b ?? '—'}% → ${a ?? '—'}%</text><text x="600" y="430" fill="#ddd7f9" font-family="sans-serif" font-size="40" text-anchor="middle">${delta != null ? (delta >= 0 ? '+' : '') + delta + ' points · ' : ''}${resolved} issue type(s) resolved</text><text x="600" y="540" fill="#ddd7f9" font-family="sans-serif" font-size="30" text-anchor="middle">Audited with ${escapeHtml(brand)} — checklist score, not a ranking guarantee</text></svg>\n`;
}

// ------------------------------------------------ watchlist
export function createWatchlistEntry(url, { sslWarnDays = 15 } = {}) {
  return { url, sslWarnDays, createdAt: new Date().toISOString(), robotsHash: null, lastStatus: null };
}
export async function checkWatchlist(entries = [], { fetchImpl = globalThis.fetch, allowPrivate = false, lookupImpl = null, tlsDaysByHost = {} } = {}) {
  const results = [];
  for (const e of entries) {
    const alerts = [];
    let origin; try { origin = new URL(e.url).origin; } catch { results.push({ url: e.url, alerts: ['invalid URL'] }); continue; }
    const home = await safeFetch(e.url, { fetchImpl, allowPrivate, lookupImpl, maxBytes: 65536, timeoutMs: 10000 });
    if (!home.ok) alerts.push(`down/unreachable: HTTP ${home.status ?? home.error ?? 'error'}`);
    const robots = await safeFetch(origin + '/robots.txt', { fetchImpl, allowPrivate, lookupImpl, maxBytes: 262144, timeoutMs: 10000 });
    const robotsHash = robots.ok ? hash(robots.body || '') : null;
    if (e.robotsHash && robotsHash && e.robotsHash !== robotsHash) alerts.push('robots.txt changed since last check');
    const days = tlsDaysByHost[new URL(e.url).hostname];
    if (days != null && days < (e.sslWarnDays ?? 15)) alerts.push(`SSL expires in ${days} day(s)`);
    results.push({ url: e.url, status: home.status, robotsHash, sslDaysLeft: days ?? null, alerts,
      entry: { ...e, robotsHash: robotsHash || e.robotsHash, lastStatus: home.status, lastCheckedAt: new Date().toISOString() } });
  }
  return { kind: 'watchlist', results, alertCount: results.reduce((n, r) => n + r.alerts.length, 0),
    note: 'Run on a schedule (cron/GitHub Actions) for alerts; Mendserp itself sends nothing unless you wire a webhook.' };
}

// ------------------------------------------------ offline vault
export async function saveToVault(dir, result, { name = null } = {}) {
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const host = (() => { try { return new URL(result.meta?.finalUrl || result.target).hostname; } catch { return 'audit'; } })();
  const file = join(dir, name || `${host}-${stamp}.json`);
  await writeFile(file, JSON.stringify({ savedAt: new Date().toISOString(), snapshot: snapshotSite(result), result }, null, 2));
  return file;
}
export async function listVault(dir) {
  try {
    const files = (await readdir(dir)).filter(f => f.endsWith('.json')).sort();
    const rows = [];
    for (const f of files) {
      try { const j = JSON.parse(await readFile(join(dir, f), 'utf8'));
        rows.push({ file: f, savedAt: j.savedAt || null, target: j.snapshot?.target || null,
          overall: j.snapshot?.scores?.overall ?? null }); }
      catch { rows.push({ file: f, error: 'unreadable' }); }
    }
    return rows;
  } catch { return []; }
}

// ------------------------------------------------ premium local models (docs-labelled)
export const PREMIUM_FEATURES = ['Client Workspace', 'SEO Task Management', 'White-label Client Portal', 'Automated Monthly Comparison'];
export function createWorkspace(name = 'My workspace') {
  return { kind: 'client-workspace', premium: true, name, clients: [], createdAt: new Date().toISOString(),
    note: 'Premium workflow model. In the open-source core this is a local JSON model, not gated.' };
}
export function addClientSite(workspace, { client, url }) {
  workspace.clients.push({ client, url, addedAt: new Date().toISOString(), snapshots: [] });
  return workspace;
}
export function createTaskBoard(issues = []) {
  return { kind: 'seo-task-management', premium: true,
    tasks: issues.map((i, n) => ({ id: `JOB-${String(n + 1).padStart(3, '0')}`, issueId: i.id,
      title: i.problem, severity: i.severity, page: i.page || i.url, status: 'todo',
      assignee: null, due: null, exactSolution: i.exactSolution, verify: i.verify })),
    note: 'Premium workflow model; local JSON in OSS core.' };
}
export function updateTask(board, taskId, patch = {}) {
  const t = board.tasks.find(x => x.id === taskId);
  if (!t) throw new Error(`task not found: ${taskId}`);
  Object.assign(t, patch);
  return t;
}
export function renderClientPortalHtml({ brand = 'Your Agency', client = 'Client', result = {}, tasks = [] } = {}) {
  const s = result.scores || {};
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(client)} — SEO report by ${escapeHtml(brand)}</title><style>body{font-family:system-ui;max-width:900px;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.4rem .6rem}</style></head><body><h1>${escapeHtml(client)}</h1><p>Prepared by ${escapeHtml(brand)} · Overall ${s.overall ?? '—'}% · Security ${s.security ?? '—'}</p><h2>Tasks</h2><table><tr><th>ID</th><th>Task</th><th>Status</th></tr>${tasks.map(t => `<tr><td>${escapeHtml(t.id)}</td><td>${escapeHtml(t.title)}</td><td>${escapeHtml(t.status)}</td></tr>`).join('')}</table><p>Checklist score, not a ranking guarantee.</p></body></html>\n`;
}
export function monthlyComparison(snapshots = []) {
  const sorted = [...snapshots].sort((a, b) => String(a.takenAt).localeCompare(String(b.takenAt)));
  const rows = sorted.map(s => ({ takenAt: s.takenAt, overall: s.scores?.overall ?? null, issues: (s.issueIds || []).length }));
  const diff = sorted.length >= 2 ? diffSnapshots(sorted[0], sorted[sorted.length - 1]) : null;
  return { kind: 'monthly-comparison', premium: true, rows, diff,
    note: 'Premium workflow: schedule monthly audits into the vault, compare here. Local model in OSS core.' };
}

// ------------------------------------------------ aggregate
export function analyzePhaseB({ pages = [], url = '', html = '', headers = {}, framework = null,
  llmsPresent = false, robotsTxt = '', tls = null, security = null, now = new Date() } = {}) {
  const platform = framework && PLATFORM_GUIDES[framework] ? framework : detectPlatform(html || htmlOf(pages[0] || {}), headers);
  const trust = analyzeTrustPages(pages, url);
  const checkout = analyzeCheckoutFriction(pages, url);
  const freshness = analyzeFreshness(pages, { now });
  const brand = analyzeBrandConsistency(pages);
  const schemaAlignment = analyzeSchemaAlignment(pages);
  const geo = analyzeGeoReadiness(pages, { llmsPresent, robotsTxt });
  const intent = analyzeIntents(pages);
  const cannibalization = analyzeCannibalization(pages);
  const brokenImages = analyzeBrokenImages(pages);
  const jsDeps = analyzeJsDependencies(pages);
  const domainTrust = analyzeDomainTrust({ url, tls, security, trust, brand });
  const privacy = analyzePrivacyLeaks(pages);
  const experience = analyzePageExperience(pages);
  const issues = attachPlatformGuides(enrichIssueGuides([
    ...trust.issues, ...checkout.issues, ...freshness.issues, ...brand.issues,
    ...schemaAlignment.issues, ...geo.issues, ...cannibalization.issues,
    ...brokenImages.issues, ...jsDeps.issues, ...privacy.issues, ...experience.issues]), platform);
  const impact = estimateImpact(issues);
  return { kind: 'phase-b', version: PHASE_B_VERSION, platform,
    platformGuide: platformFixGuide(platform),
    trust, checkout, freshness, brand, schemaAlignment, geo, intent,
    cannibalization, brokenImages, jsDeps, domainTrust, privacy, experience,
    impact, issues,
    premium: { features: PREMIUM_FEATURES, note: 'Premium = extra workflow (workspace/tasks/portal/monthly). Free audit core stays strong; OSS models are local and ungated.' } };
}
export function renderPhaseBMarkdown(pb, result = {}) {
  const owner = businessOwnerSummary(result, pb);
  const lines = ['## Phase B checks (v2.2)', '',
    `Platform: **${pb.platform}** — fixes: ${pb.platformGuide.where}`, '',
    '### Business owner view', owner.summary, '',
    `Trust pages ${pb.trust.score}% · GEO readiness ${pb.geo.score}% · Domain trust ${pb.domainTrust.score ?? '—'}% (signal checklist, not DA/DR) · Page experience ${pb.experience.score}%`,
    '', pb.geo.preview, '',
    '### Search intent (from URL/title/H1 wording)', ...Object.entries(pb.intent.counts).map(([k, v]) => `- ${k}: ${v} page(s)`),
    '', '### Impact estimate (qualitative)', `- High: ${pb.impact.counts.high} · Medium: ${pb.impact.counts.medium} · Low: ${pb.impact.counts.low}`,
    `_${pb.impact.note}_`, '',
    '### Domain trust signals', ...pb.domainTrust.signals.map(s => `- ${s.name}: **${s.status}** (${s.evidence})`),
    '', `Premium workflow (extra, free core unchanged): ${pb.premium.features.join(', ')}.`, ''];
  return lines.join('\n');
}
