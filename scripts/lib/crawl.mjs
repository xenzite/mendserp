// Mendserp crawler (v0.9) — original, zero-dependency, link-following BFS.
//
// What it does, in order:
//   1. Fetches robots.txt (SSRF-guarded) and parses it properly: groups,
//      Allow/Disallow with longest-match + wildcards, Crawl-delay, Sitemap
//      lines. The crawl respects it by default (--ignore-robots to override,
//      for your own site only).
//   2. Seeds the queue from sitemaps (robots.txt Sitemap: lines +
//      /sitemap.xml, recursing into sitemap indexes with cycle protection)
//      AND from the start URL, then follows internal links breadth-first —
//      pages missing from the sitemap are still found, and sitemap pages
//      linked from nowhere are reported as orphans.
//   3. Every request goes through safeFetch (see seo.mjs): SSRF guard on
//      the first URL and every redirect hop, timeout, size cap, manual
//      redirects with chain/loop evidence, per-host rate limiting.
//   4. Records per URL: status, final URL, redirect chain/loop,
//      X-Robots-Tag, meta robots, canonical (+ canonical chain/loop
//      analysis), compression, bytes, depth, inlinks/outlinks, indexable.
//   5. Deep validation of sitemap (index recursion, duplicates, lastmod,
//      priority/changefreq, cross-host, non-indexable entries), robots
//      (malformed lines, relative Sitemap, per-crawler blocks) and schema
//      (required fields per @type, deprecated types, rich-result
//      eligibility — eligibility is not a guarantee of a rich result).
// Every issue is Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify with proof
// (page, observed, exact change), same contract as the core audit.
import { auditHtml, parseHtml, safeFetch, makeRateLimiter, blockedCrawlers,
  SEARCH_CRAWLERS, AI_CRAWLERS, attachSolutions, attachProof, enrichFix,
  rankingReadiness, engineReadiness, criticalSummary, CRITICAL_SCORE_CAP,
  decode, isUtilityPath } from './seo.mjs';
import { applyConfigToChecks, isIgnored, scoreOf } from './config.mjs';
import { enrichIssueGuide, enrichIssueGuides } from './guide.mjs';

function enrichRawIssues(issues, prefix, page, why, solution, steps, verify) {
  return enrichIssueGuides((issues || []).map((i, n) => ({
    ...i, id: i.id || `${prefix}-${n + 1}`, page: i.url || page,
    problem: i.problem || i.message, evidence: i.evidence || i.message,
    why: i.why || why, solution: i.solution || solution,
    steps: i.steps || steps, verify: i.verify || verify,
  })));
}

export const CRAWL_UA_TOKEN = 'mendserp';

// ---- URL normalisation ----------------------------------------------------
export function normalizeUrl(raw, base = null) {
  try {
    const u = base ? new URL(raw, base) : new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}
const sameOrigin = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };
const NON_HTML_EXT = /\.(?:pdf|jpe?g|png|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|zip|gz|mp4|mp3|woff2?|ttf|eot|rss|atom)$/i;
export const looksLikePage = url => {
  try { const p = new URL(url).pathname; return !NON_HTML_EXT.test(p); } catch { return false; }
};

// ---- robots.txt: parse, match, validate ----------------------------------
export function parseRobots(txt) {
  const groups = [], sitemaps = [], issues = [];
  let agents = [], rules = [], crawlDelay = null, seenRule = false;
  const flush = () => {
    if (agents.length) groups.push({ agents, rules, crawlDelay });
    agents = []; rules = []; crawlDelay = null; seenRule = false;
  };
  if (txt == null) return { present: false, groups, sitemaps, issues: enrichRawIssues([{ severity: 'medium', message: 'robots.txt is missing (404 or unreachable)' }], 'robots-issue', 'robots.txt', 'robots.txt tells crawlers what they may index and where the sitemap lives.', 'User-agent: *\nAllow: /\n\nSitemap: https://[your-domain]/sitemap.xml', ['Create robots.txt in the site root.', 'Paste the example and replace [your-domain].', 'Deploy it.'], 'Open /robots.txt in a browser and re-run Mendserp.') };
  txt.split(/\r?\n/).forEach((rawLine, i) => {
    const line = rawLine.split('#')[0].trim();
    if (!line) return;
    const m = line.match(/^([a-z][a-z-]*)\s*:\s*(.*)$/i);
    if (!m) { issues.push({ severity: 'medium', message: `robots.txt line ${i + 1} is not "field: value": "${rawLine.trim().slice(0, 80)}"` }); return; }
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (seenRule) flush();
      if (!val) issues.push({ severity: 'medium', message: `robots.txt line ${i + 1}: empty User-agent` });
      agents.push(val.toLowerCase());
    } else if (key === 'disallow' || key === 'allow') {
      seenRule = true;
      if (!agents.length) issues.push({ severity: 'medium', message: `robots.txt line ${i + 1}: ${key} rule before any User-agent (ignored by crawlers)` });
      if (val && !val.startsWith('/') && !val.startsWith('*'))
        issues.push({ severity: 'medium', message: `robots.txt line ${i + 1}: ${key} path "${val}" does not start with / (crawlers may ignore it)` });
      rules.push({ type: key, path: val });
    } else if (key === 'crawl-delay') {
      seenRule = true;
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) issues.push({ severity: 'low', message: `robots.txt line ${i + 1}: Crawl-delay "${val}" is not a number of seconds` });
      else crawlDelay = n;
    } else if (key === 'sitemap') {
      if (!/^https?:\/\//i.test(val))
        issues.push({ severity: 'high', message: `robots.txt line ${i + 1}: Sitemap "${val}" is not an absolute URL (must start with https://)` });
      else sitemaps.push(val);
    } else if (key === 'host' || key === 'clean-param') {
      // Yandex extensions: recognised, not an error.
    } else {
      issues.push({ severity: 'low', message: `robots.txt line ${i + 1}: unknown field "${key}" (most crawlers ignore it)` });
    }
  });
  flush();
  const blocked = blockedCrawlers(txt);
  if (blocked.search.length)
    issues.push({ severity: 'critical', message: `robots.txt fully blocks search crawler(s): ${blocked.search.join(', ')} (Disallow: /)` });
  return { present: true, groups, sitemaps, issues: enrichRawIssues(issues, 'robots-issue', 'robots.txt', 'Malformed or blocking robots rules are ignored or stop indexing.', 'User-agent: *\nAllow: /\n\nSitemap: https://[your-domain]/sitemap.xml', ['Open robots.txt.', 'Fix the exact line named in the evidence.', 'Remove Disallow: / for search crawlers unless hiding the site is deliberate.', 'Deploy.'], 'Open /robots.txt and re-run the crawl; robots-deep passes.'), blockedSearch: blocked.search, blockedAi: blocked.ai };
}

const ruleMatches = (rulePath, path) => {
  if (!rulePath) return false;
  const anchored = rulePath.endsWith('$');
  const pat = (anchored ? rulePath.slice(0, -1) : rulePath)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + pat + (anchored ? '$' : '')).test(path);
};
// Longest matching rule wins; Allow wins ties (the de-facto standard).
export function robotsAllows(parsed, url, agent = CRAWL_UA_TOKEN) {
  if (!parsed || !parsed.present) return { allowed: true, rule: null };
  let path; try { const u = new URL(url); path = u.pathname + u.search; } catch { path = String(url); }
  const token = agent.toLowerCase();
  let group = parsed.groups.find(g => g.agents.includes(token))
    || parsed.groups.find(g => g.agents.some(a => a !== '*' && token.includes(a)))
    || parsed.groups.find(g => g.agents.includes('*'));
  if (!group) return { allowed: true, rule: null };
  let best = null;
  for (const r of group.rules) {
    if (!r.path || !ruleMatches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length
      || (r.path.length === best.path.length && r.type === 'allow')) best = r;
  }
  if (!best) return { allowed: true, rule: null, crawlDelay: group.crawlDelay };
  return { allowed: best.type === 'allow', rule: `${best.type === 'allow' ? 'Allow' : 'Disallow'}: ${best.path}`, crawlDelay: group.crawlDelay };
}

// ---- sitemap: parse + deep validation -------------------------------------
const CHANGEFREQ = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);
export function parseSitemap(xml) {
  if (!xml) return { kind: null, entries: [], issues: enrichRawIssues([{ severity: 'medium', message: 'sitemap is empty or unreachable' }], 'sitemap-issue', 'sitemap.xml', 'A sitemap helps search engines discover every important page.', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://[your-domain]/</loc></url>\n</urlset>', ['Generate sitemap.xml from your CMS/build.', 'List only canonical indexable 200 URLs.', 'Reference it in robots.txt and deploy.'], 'Open /sitemap.xml and re-run the crawl.') };
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const isUrlset = /<urlset[\s>]/i.test(xml);
  const issues = [];
  if (!isIndex && !isUrlset) issues.push({ severity: 'high', message: 'sitemap has neither <urlset> nor <sitemapindex> — crawlers will reject it' });
  const entries = [];
  const blockRe = isIndex ? /<sitemap>([\s\S]*?)<\/sitemap>/gi : /<url>([\s\S]*?)<\/url>/gi;
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`, 'i'));
    return m ? decode(m[1]) : null;
  };
  for (const m of xml.matchAll(blockRe)) {
    entries.push({
      loc: tag(m[1], 'loc'), lastmod: tag(m[1], 'lastmod'),
      changefreq: tag(m[1], 'changefreq'), priority: tag(m[1], 'priority'),
    });
  }
  if ((isIndex || isUrlset) && !entries.length)
    issues.push({ severity: 'high', message: `sitemap ${isIndex ? 'index' : 'urlset'} contains no entries` });
  if (entries.length > 50000)
    issues.push({ severity: 'high', message: `sitemap has ${entries.length} entries — over the 50,000 URL limit per file; split it under a sitemap index` });
  return { kind: isIndex ? 'index' : isUrlset ? 'urlset' : null, entries, issues: enrichRawIssues(issues, 'sitemap-issue', 'sitemap.xml', 'Sitemap errors waste crawl budget and teach engines to distrust the file.', '<url><loc>https://[your-domain]/[canonical-page]</loc><lastmod>[YYYY-MM-DD]</lastmod></url>', ['Regenerate the sitemap.', 'Keep only canonical, indexable, 200 URLs on this host.', 'Fix the exact entry named in the evidence.', 'Deploy and resubmit in Search Console/Bing.'], 'Re-run the crawl; sitemap-deep passes.') };
}
export function validateSitemapEntries(entries, { origin = null, now = new Date() } = {}) {
  const issues = [], seen = new Set();
  for (const e of entries) {
    if (!e.loc) { issues.push({ severity: 'high', url: null, message: 'sitemap entry without <loc>' }); continue; }
    if (!/^https?:\/\//i.test(e.loc)) { issues.push({ severity: 'high', url: e.loc, message: `sitemap <loc> is not an absolute URL: ${e.loc}` }); continue; }
    if (seen.has(e.loc)) issues.push({ severity: 'medium', url: e.loc, message: `duplicate sitemap entry: ${e.loc}` });
    seen.add(e.loc);
    if (origin && !sameOrigin(e.loc, origin))
      issues.push({ severity: 'medium', url: e.loc, message: `sitemap entry is on a different host (${new URL(e.loc).host}) — engines ignore cross-host entries unless verified: ${e.loc}` });
    if (e.loc.startsWith('http://'))
      issues.push({ severity: 'medium', url: e.loc, message: `sitemap entry uses http:// (use the https canonical): ${e.loc}` });
    if (e.lastmod) {
      const d = new Date(e.lastmod);
      if (Number.isNaN(d.getTime())) issues.push({ severity: 'medium', url: e.loc, message: `sitemap lastmod "${e.lastmod}" is not a valid date for ${e.loc}` });
      else if (d > now) issues.push({ severity: 'medium', url: e.loc, message: `sitemap lastmod ${e.lastmod} is in the future for ${e.loc} — fake freshness teaches crawlers to ignore lastmod` });
    }
    if (e.changefreq && !CHANGEFREQ.has(e.changefreq.toLowerCase()))
      issues.push({ severity: 'low', url: e.loc, message: `sitemap changefreq "${e.changefreq}" is invalid (always/hourly/daily/weekly/monthly/yearly/never) for ${e.loc}` });
    if (e.priority != null && e.priority !== '') {
      const n = Number(e.priority);
      if (!Number.isFinite(n) || n < 0 || n > 1)
        issues.push({ severity: 'low', url: e.loc, message: `sitemap priority "${e.priority}" is outside 0.0-1.0 for ${e.loc}` });
    }
  }
  return enrichRawIssues(issues, 'sitemap-issue', 'sitemap.xml', 'Invalid sitemap entries are ignored and waste crawl budget.', '<url><loc>https://[your-domain]/[canonical-page]</loc><lastmod>[YYYY-MM-DD]</lastmod></url>', ['Open/regenerate sitemap.xml.', 'Fix or remove the exact entry named in the evidence.', 'Keep only canonical indexable 200 URLs.', 'Deploy and resubmit the sitemap.'], 'Re-run the crawl; sitemap-deep passes.');
}

// ---- schema: deep validation ----------------------------------------------
// Required fields are the ones rich-result documentation asks for; missing
// them means "not eligible", never "penalised". Deprecated/restricted types
// are flagged so nobody builds on a dead format.
export const SCHEMA_REQUIRED = {
  Article: ['headline', 'author', 'datePublished'],
  NewsArticle: ['headline', 'author', 'datePublished', 'image'],
  BlogPosting: ['headline', 'author', 'datePublished'],
  Product: ['name'],
  LocalBusiness: ['name', 'address'],
  Organization: ['name', 'url'],
  WebSite: ['name', 'url'],
  WebPage: ['name'],
  Person: ['name'],
  BreadcrumbList: ['itemListElement'],
  FAQPage: ['mainEntity'],
  VideoObject: ['name', 'description', 'thumbnailUrl', 'uploadDate'],
  Event: ['name', 'startDate', 'location'],
  Recipe: ['name', 'image', 'recipeIngredient', 'recipeInstructions'],
  JobPosting: ['title', 'description', 'datePosted', 'hiringOrganization', 'jobLocation'],
  Review: ['itemReviewed', 'reviewRating', 'author'],
  AggregateRating: ['ratingValue', 'reviewCount'],
  Course: ['name', 'description', 'provider'],
  SoftwareApplication: ['name', 'applicationCategory', 'operatingSystem'],
  HowTo: ['name', 'step'],
  QAPage: ['mainEntity'],
  ProfilePage: ['mainEntity'],
};
const SCHEMA_DEPRECATED = {
  HowTo: 'Google removed HowTo rich results (2023); keep the markup only if other consumers use it',
  FAQPage: 'Google shows FAQ rich results only for well-known authoritative government/health sites since 2023',
  SpecialAnnouncement: 'deprecated — the COVID-era type is no longer supported for rich results',
  ClaimReview: 'fact-check rich results were retired by Google (2025)',
};
const RICH_TYPES = new Set(['Article', 'NewsArticle', 'BlogPosting', 'Product', 'LocalBusiness',
  'BreadcrumbList', 'VideoObject', 'Event', 'Recipe', 'JobPosting', 'Review', 'Course', 'SoftwareApplication']);
export function extractJsonLd(html) {
  return [...(html || '').matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
}
export function validateSchema(html, url = null) {
  const issues = [], entities = [];
  const blocks = extractJsonLd(html);
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${path}[${i}]`)); return; }
    const types = [].concat(node['@type'] || []).filter(Boolean);
    for (const type of types) {
      const required = SCHEMA_REQUIRED[type] || [];
      const missing = required.filter(f => node[f] == null || node[f] === ''
        || (Array.isArray(node[f]) && !node[f].length));
      if (type === 'Product' && !node.offers && !node.review && !node.aggregateRating)
        missing.push('offers (or review/aggregateRating)');
      if (type === 'Product' && node.offers) {
        const offers = [].concat(node.offers)[0] || {};
        for (const f of ['price', 'priceCurrency']) if (offers[f] == null) missing.push(`offers.${f}`);
      }
      if (type === 'FAQPage' && Array.isArray(node.mainEntity)) {
        node.mainEntity.forEach((q, i) => {
          if (!q?.name || !q?.acceptedAnswer?.text)
            issues.push({ severity: 'medium', url, message: `FAQPage question ${i + 1} on ${url || 'page'} lacks name or acceptedAnswer.text` });
        });
      }
      if (type === 'BreadcrumbList' && Array.isArray(node.itemListElement)) {
        node.itemListElement.forEach((it, i) => {
          if (it?.position == null || !(it?.name || it?.item))
            issues.push({ severity: 'medium', url, message: `BreadcrumbList item ${i + 1} on ${url || 'page'} lacks position or name/item` });
        });
      }
      entities.push({ type, missing, deprecated: SCHEMA_DEPRECATED[type] || null,
        richEligible: RICH_TYPES.has(type) && missing.length === 0 });
      if (missing.length)
        issues.push({ severity: 'medium', url, message: `${type} schema on ${url || 'page'} is missing required field(s): ${missing.join(', ')} — not eligible for its rich result until added (true facts only)` });
      if (SCHEMA_DEPRECATED[type])
        issues.push({ severity: 'low', url, message: `${type} schema on ${url || 'page'}: ${SCHEMA_DEPRECATED[type]}` });
    }
    for (const [k, v] of Object.entries(node)) if (k !== '@type') walk(v, `${path}.${k}`);
  };
  blocks.forEach((block, i) => {
    let data;
    try { data = JSON.parse(block); }
    catch { issues.push({ severity: 'high', url, message: `JSON-LD block ${i + 1} on ${url || 'page'} is invalid JSON — crawlers ignore the whole block` }); return; }
    const ctx = data?.['@context'];
    if (!ctx || !/schema\.org/i.test(String(ctx)))
      issues.push({ severity: 'medium', url, message: `JSON-LD block ${i + 1} on ${url || 'page'} has no "@context": "https://schema.org"` });
    if (!data?.['@type'] && !data?.['@graph'])
      issues.push({ severity: 'medium', url, message: `JSON-LD block ${i + 1} on ${url || 'page'} has no @type (and no @graph)` });
    walk(data, '$');
  });
  return { blocks: blocks.length, entities, issues: enrichRawIssues(issues, 'schema-issue', url || 'page', 'Incomplete or invalid structured data is ignored for rich results and AI-answer presentation.', '<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"[RealType]","name":"[real name]","url":"[page URL]"}\n</script>', ['Open the JSON-LD block named in the evidence.', 'Add only true required fields or remove the unsupported type.', 'Validate the JSON and deploy.'], 'Use Google Rich Results Test, then re-run Mendserp; schema-deep passes.'),
    richEligible: entities.filter(e => e.richEligible).map(e => e.type) };
}

// ---- issue construction (Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify) ---
const ISSUE_HELP = {
  'http-error': { check: 'crawl-status', why: 'Error pages cannot be indexed; links to them waste crawl budget and send visitors to a dead end.' },
  'fetch-error': { check: 'crawl-status', why: 'A URL that times out or fails to fetch looks broken to crawlers and visitors alike.' },
  'ssrf-blocked': { check: 'crawl-status', why: 'Mendserp refused to fetch a private/metadata address. If your own site links or redirects there, that is a misconfiguration — and a security smell.' },
  'redirect-chain': { check: 'crawl-redirects', why: 'Each extra hop adds latency and can drop ranking signals; crawlers may stop following long chains.' },
  'redirect-loop': { check: 'crawl-redirects', why: 'A redirect loop makes the page unreachable for crawlers and visitors.' },
  'x-robots-noindex': { check: 'crawl-indexability', why: 'X-Robots-Tag: noindex hides the page from search even though the HTML looks indexable — a classic staging leftover.' },
  'sitemap-noindex': { check: 'crawl-indexability', why: 'Listing a noindex URL in the sitemap sends contradictory signals; engines may drop the URL and trust the sitemap less.' },
  'sitemap-blocked': { check: 'crawl-indexability', why: 'A sitemap URL blocked by robots.txt can never be fetched, so its content cannot be indexed.' },
  'robots-blocked-linked': { check: 'crawl-indexability', why: 'Internal links point at a robots-blocked URL: authority flows to a page crawlers cannot fetch.' },
  'canonical-chain': { check: 'crawl-canonical-chain', why: 'Canonical chains are often ignored, so duplicates compete instead of consolidating signals.' },
  'canonical-loop': { check: 'crawl-canonical-chain', why: 'Canonicals pointing in a circle give engines no winner; they pick one themselves, maybe the wrong one.' },
  'canonical-bad-target': { check: 'crawl-canonical-chain', why: 'A canonical to a redirect, error, noindex or blocked page is usually ignored.' },
  'orphan': { check: 'crawl-orphans', why: 'Orphan pages receive no internal authority and are crawled rarely, however good the content is.' },
  'deep-page': { check: 'crawl-orphans', why: 'Pages 4+ clicks from home are discovered late and get little internal authority.' },
  'no-compression': { check: 'crawl-compression', why: 'Uncompressed HTML is 3-5x larger on the wire; slow first paint hurts visitors and Core Web Vitals.' },
  'sitemap-issue': { check: 'sitemap-deep', why: 'Sitemap problems waste crawl budget and teach engines to distrust the file.' },
  'robots-issue': { check: 'robots-deep', why: 'Malformed robots rules are silently ignored or block more than intended.' },
  'schema-issue': { check: 'schema-deep', why: 'Incomplete structured data is ignored for rich results and AI-answer presentation.' },
  'broken-internal-link': { check: 'crawl-status', why: 'Broken internal links waste crawl budget, frustrate visitors and signal a neglected site.' },
};
// Reuse the core solution catalogue (keyed by site-check id) so every crawl
// issue carries the same exact solution/steps/verify contract.
function makeIssue(id, severity, url, problem, evidence, origin) {
  const help = ISSUE_HELP[id] || { check: 'crawl-status', why: 'Fixing this helps crawlers reach and index the page.' };
  const probe = { id: help.check, detail: evidence, fix: problem };
  const [enriched] = attachSolutions([{ ...probe, status: 'fail', weight: 5, severity }], { base: origin, url, target: origin });
  return enrichIssueGuide({ id, check: help.check, severity, url, page: url, problem, evidence, why: help.why,
    exactSolution: enriched.exactSolution, solution: enriched.solution, solutionLang: enriched.solutionLang, steps: enriched.beginnerSteps, beginnerSteps: enriched.beginnerSteps, codeExample: enriched.codeExample,
    verify: enriched.verify, effort: 'manual',
    proof: { page: url, check: id, observed: evidence, recommendation: problem,
      exactChange: enriched.solution, why: help.why, verify: enriched.verify } });
}

// ---- the crawler ------------------------------------------------------------
export async function crawlSite(startUrl, {
  maxPages = 100, maxDepth = 5, concurrency = 4, delayMs = 100,
  timeoutMs = 10000, maxBytes = 2 * 1024 * 1024, respectRobots = true,
  allowPrivate = false, fetchImpl = globalThis.fetch, lookupImpl = null, config = null, includeHtml = false, userAgent = undefined,
} = {}) {
  const start = normalizeUrl(startUrl);
  if (!start) throw new Error(`Not a valid http(s) URL: ${startUrl}`);
  const origin = new URL(start).origin;
  const rateLimit = makeRateLimiter(delayMs);
  const fetchOpts = { fetchImpl, lookupImpl, allowPrivate, timeoutMs, maxBytes, rateLimit, ...(userAgent?{userAgent}:{}) };

  // 1. robots.txt first — it decides what we may fetch and where sitemaps are.
  const robotsRes = await safeFetch(origin + '/robots.txt', fetchOpts);
  const robotsTxt = robotsRes.ok ? robotsRes.body : null;
  const robots = parseRobots(robotsTxt);
  const crawlDelaySec = robots.groups
    .find(g => g.agents.includes(CRAWL_UA_TOKEN) || g.agents.includes('*'))?.crawlDelay;
  // Honour a robots Crawl-delay when it asks for slower than our rate limit.
  const effectiveDelay = Math.max(delayMs, crawlDelaySec ? Math.min(crawlDelaySec * 1000, 5000) : 0);
  const pageRateLimit = effectiveDelay === delayMs ? rateLimit : makeRateLimiter(effectiveDelay);

  // 2. Sitemap seeds (recursive index, cycle-safe, same SSRF guard).
  const sitemapUrls = [], sitemapIssues = [], sitemapsSeen = [];
  const sitemapQueue = [...new Set([...robots.sitemaps, origin + '/sitemap.xml'])];
  const sitemapVisited = new Set();
  let sitemapText = null;
  while (sitemapQueue.length && sitemapsSeen.length < 20) {
    const smUrl = sitemapQueue.shift();
    if (sitemapVisited.has(smUrl)) {
      sitemapIssues.push({ severity: 'medium', url: smUrl, message: `sitemap index cycle: ${smUrl} listed more than once` });
      continue;
    }
    sitemapVisited.add(smUrl);
    const res = await safeFetch(smUrl, { ...fetchOpts, rateLimit: pageRateLimit });
    if (!res.ok) {
      if (smUrl !== origin + '/sitemap.xml' || robots.sitemaps.length)
        sitemapIssues.push({ severity: 'high', url: smUrl, message: `sitemap ${smUrl} could not be fetched (${res.error || 'HTTP ' + res.status})` });
      continue;
    }
    sitemapsSeen.push(smUrl);
    if (smUrl === origin + '/sitemap.xml') sitemapText = res.body;
    const parsed = parseSitemap(res.body);
    for (const i of parsed.issues) sitemapIssues.push({ ...i, url: i.url || smUrl, message: `${smUrl}: ${i.message}` });
    sitemapIssues.push(...validateSitemapEntries(parsed.entries, { origin }));
    if (parsed.kind === 'index') {
      for (const e of parsed.entries) if (e.loc) sitemapQueue.push(e.loc);
    } else {
      for (const e of parsed.entries) if (e.loc && /^https?:\/\//i.test(e.loc)) sitemapUrls.push(e.loc);
    }
  }
  const sitemapSet = new Set(sitemapUrls.map(u => normalizeUrl(u)).filter(Boolean));

  // llms.txt for the per-page audit checks.
  const llmsRes = await safeFetch(origin + '/llms.txt', { ...fetchOpts, rateLimit: pageRateLimit });
  const llmsTxt = llmsRes.ok ? llmsRes.body : null;

  // 3. BFS: start URL (depth 0) + sitemap seeds (depth 1 unless home),
  //    then internal links level by level.
  const queue = [], queued = new Map(); // url -> {depth, source}
  const ignoredUrls = [];
  const enqueue = (url, depth, source) => {
    const norm = normalizeUrl(url);
    if (!norm || !sameOrigin(norm, origin) || !looksLikePage(norm)) return false;
    // v1.1 config ignore globs match the URL path ("/drafts/**" or
    // "drafts/**"). The start URL itself is always crawled.
    if (config && norm !== start && isIgnored(config, new URL(norm).pathname)) {
      if (!ignoredUrls.includes(norm)) ignoredUrls.push(norm);
      return false;
    }
    const prev = queued.get(norm);
    if (prev) { if (depth < prev.depth) { prev.depth = depth; prev.source = source; } return false; }
    if (queued.size >= maxPages) return false;
    const item = { url: norm, depth, source };
    queued.set(norm, item); queue.push(item); return true;
  };
  enqueue(start, 0, 'start');
  for (const u of sitemapSet) enqueue(u, normalizeUrl(u) === start ? 0 : 1, 'sitemap');

  const records = new Map(); // url -> crawl record
  const inlinks = new Map(); // url -> Set of source urls
  const linkSources = new Map(); // target -> [sources] for broken-link proof
  let externalLinks = 0;
  const externalSeen = new Set();

  const processOne = async item => {
    const { url, depth, source } = item;
    const robotsVerdict = robotsAllows(robots, url);
    const rec = { url, depth, source, inSitemap: sitemapSet.has(url),
      robotsAllowed: robotsVerdict.allowed, robotsRule: robotsVerdict.rule,
      status: null, finalUrl: url, redirectChain: [], loop: false,
      xRobotsTag: null, metaRobots: null, canonical: null, contentType: null,
      contentEncoding: null, compressed: false, bytes: 0, truncated: false,
      durationMs: null, indexable: false, inlinks: 0, outlinks: 0,
      externalOutlinks: 0, title: null, error: null, blocked: false,
      schema: null, evidence: '' };
    records.set(url, rec);
    if (respectRobots && !robotsVerdict.allowed) {
      rec.error = `Blocked by robots.txt (${robotsVerdict.rule}) — not fetched`;
      rec.evidence = `${url} — ${rec.error}`;
      return rec;
    }
    const res = await safeFetch(url, { ...fetchOpts, rateLimit: pageRateLimit });
    rec.status = res.status; rec.finalUrl = res.finalUrl; rec.redirectChain = res.redirectChain;
    rec.loop = !!res.loop; rec.xRobotsTag = res.xRobotsTag; rec.contentType = res.contentType;
    rec.contentEncoding = res.contentEncoding;
    rec.compressed = /gzip|br|deflate|zstd/i.test(res.contentEncoding || '');
    rec.bytes = res.bytes; rec.truncated = res.truncated; rec.durationMs = res.durationMs;
    rec.blocked = !!res.blocked; rec.error = res.ok ? null : (res.error || `HTTP ${res.status}`);
    rec.evidence = `${url} — status ${res.status ?? 'none'}, depth ${depth}, `
      + `${res.redirectChain.length} redirect(s)${res.loop ? ' (LOOP)' : ''}`
      + `${res.xRobotsTag ? `, X-Robots-Tag: ${res.xRobotsTag}` : ''}`
      + `, ${res.contentEncoding || 'no compression'}, ${res.bytes} bytes`
      + `${res.error && !res.ok ? `, ${res.error}` : ''}`;
    if (res.ok && /html/i.test(res.contentType || 'text/html')) {
      const parsed = parseHtml(res.body);
      rec.title = parsed.title; rec.metaRobots = parsed.robotsMeta;
      rec.canonical = parsed.canonical ? normalizeUrl(parsed.canonical, res.finalUrl) : null;
      rec.schema = validateSchema(res.body, url);
      if (includeHtml) { rec.html = res.body; rec.headers = res.headers; }
      const audit = auditHtml(res.body, { robotsTxt, sitemap: sitemapText, llmsTxt,
        url: res.finalUrl, target: start, base: origin, xRobotsTag: res.xRobotsTag, config });
      rec.audit = { score: audit.score, checks: audit.checks, topFixes: audit.topFixes,
        hreflangs: parsed.hreflangs, title: parsed.title, description: parsed.description };
      // Verify canonical targets too (same origin only): a chain/loop/bad
      // target can only be proven by fetching where the canonical points.
      if (rec.canonical && rec.canonical !== url && depth + 1 <= maxDepth)
        enqueue(rec.canonical, depth + 1, 'canonical');
      // Follow internal links (BFS): depth+1, same origin, page-like only.
      const seenOut = new Set();
      for (const href of parsed.anchors) {
        if (/^(mailto:|tel:|javascript:|data:|#)/i.test(href)) continue;
        const abs = normalizeUrl(href, res.finalUrl);
        if (!abs) continue;
        if (!sameOrigin(abs, origin)) {
          if (!externalSeen.has(abs)) { externalSeen.add(abs); externalLinks++; }
          rec.externalOutlinks++; continue;
        }
        if (!looksLikePage(abs) || seenOut.has(abs)) continue;
        seenOut.add(abs); rec.outlinks++;
        if (!inlinks.has(abs)) inlinks.set(abs, new Set());
        inlinks.get(abs).add(url);
        if (!linkSources.has(abs)) linkSources.set(abs, []);
        linkSources.get(abs).push(url);
        if (depth + 1 <= maxDepth) enqueue(abs, depth + 1, 'link');
      }
    }
    const noindex = /noindex/i.test(rec.metaRobots || '') || /noindex/i.test(rec.xRobotsTag || '');
    rec.indexable = res.ok && res.redirectChain.length === 0 && !noindex && robotsVerdict.allowed
      && (!rec.canonical || rec.canonical === normalizeUrl(res.finalUrl));
    return rec;
  };

  // Level-by-level BFS with a concurrency limit inside each level.
  while (queue.length) {
    const levelDepth = Math.min(...queue.map(q => q.depth));
    const level = queue.filter(q => q.depth === levelDepth);
    for (const q of level) queue.splice(queue.indexOf(q), 1);
    let next = 0;
    const workers = Array.from({ length: Math.max(1, Math.min(concurrency, level.length)) }, async () => {
      while (next < level.length) await processOne(level[next++]);
    });
    await Promise.all(workers);
  }
  for (const rec of records.values()) rec.inlinks = inlinks.get(rec.url)?.size || 0;

  // 4. Canonical chain/loop analysis over the crawled set.
  const canonicalOf = new Map();
  for (const rec of records.values()) if (rec.canonical) canonicalOf.set(rec.url, rec.canonical);
  const canonicalIssues = [];
  for (const rec of records.values()) {
    if (!rec.canonical || rec.canonical === rec.url) continue;
    const chain = [rec.url]; let cur = rec.canonical; let loop = false;
    while (cur && canonicalOf.has(cur) && canonicalOf.get(cur) !== cur) {
      if (chain.includes(cur)) { loop = true; break; }
      chain.push(cur); cur = canonicalOf.get(cur);
      if (chain.length > 10) break;
    }
    if (loop) canonicalIssues.push(makeIssue('canonical-loop', 'high', rec.url,
      `Canonical loop: ${[...chain, cur].join(' -> ')}`,
      `${rec.url} canonical chain loops: ${[...chain, cur].join(' -> ')}`, origin));
    else if (chain.length > 1) canonicalIssues.push(makeIssue('canonical-chain', 'medium', rec.url,
      `Canonical chain (${chain.length} hops): ${[...chain, cur].join(' -> ')} — point ${rec.url} straight at ${cur}`,
      `${rec.url} -> canonical ${rec.canonical} -> ... -> ${cur} (${chain.length} hops observed in crawl)`, origin));
    const target = records.get(rec.canonical);
    if (target && (target.status !== 200 || /noindex/i.test(target.metaRobots || '')
      || /noindex/i.test(target.xRobotsTag || '') || !target.robotsAllowed || target.redirectChain.length))
      canonicalIssues.push(makeIssue('canonical-bad-target', 'high', rec.url,
        `Canonical of ${rec.url} points at ${rec.canonical}, which is ${target.status !== 200 ? `HTTP ${target.status}` : target.redirectChain.length ? 'a redirect' : 'noindex/blocked'} — engines usually ignore such canonicals`,
        `${rec.url} canonical=${rec.canonical}; target status=${target.status}, redirects=${target.redirectChain.length}, metaRobots=${target.metaRobots || 'none'}, X-Robots-Tag=${target.xRobotsTag || 'none'}, robotsAllowed=${target.robotsAllowed}`, origin));
    if (!sameOrigin(rec.canonical, origin))
      canonicalIssues.push(makeIssue('canonical-bad-target', 'medium', rec.url,
        `Canonical of ${rec.url} points to another host: ${rec.canonical} (deliberate syndication only)`,
        `${rec.url} canonical=${rec.canonical} is cross-host`, origin));
  }

  // 5. Issues from records + deep validation.
  const issues = [...canonicalIssues];
  for (const rec of records.values()) {
    if (rec.blocked) issues.push(makeIssue('ssrf-blocked', 'high', rec.url,
      `SSRF guard refused ${rec.url}: ${rec.error}`, rec.evidence, origin));
    else if (rec.loop) issues.push(makeIssue('redirect-loop', 'critical', rec.url,
      `Redirect loop at ${rec.url}: ${rec.redirectChain.map(h => `${h.url} (${h.status})`).join(' -> ')} -> ${rec.finalUrl}`,
      rec.evidence, origin));
    else if (rec.status != null && rec.status >= 400) {
      const sources = linkSources.get(rec.url) || [];
      issues.push(makeIssue(sources.length ? 'broken-internal-link' : 'http-error',
        rec.status >= 500 ? 'critical' : 'high', rec.url,
        `${rec.url} returns HTTP ${rec.status}${sources.length ? ` and is linked from ${sources.slice(0, 3).join(', ')}${sources.length > 3 ? ` (+${sources.length - 3} more)` : ''}` : ''}${rec.inSitemap ? ' and is listed in the sitemap' : ''}`,
        rec.evidence, origin));
    } else if (rec.error && rec.status == null && rec.robotsAllowed)
      issues.push(makeIssue('fetch-error', 'high', rec.url,
        `Could not fetch ${rec.url}: ${rec.error}`, rec.evidence, origin));
    if (rec.redirectChain.length > 1 && !rec.loop)
      issues.push(makeIssue('redirect-chain', 'medium', rec.url,
        `Redirect chain (${rec.redirectChain.length} hops): ${rec.redirectChain.map(h => `${h.url} (${h.status})`).join(' -> ')} -> ${rec.finalUrl}`,
        rec.evidence, origin));
    if (/noindex/i.test(rec.xRobotsTag || '') && (!isUtilityPath(rec.url) || rec.inSitemap))
      issues.push(makeIssue('x-robots-noindex', rec.inSitemap ? 'high' : 'medium', rec.url,
        `${rec.url} sends X-Robots-Tag: ${rec.xRobotsTag}${rec.inSitemap ? ' but is listed in the sitemap' : ''}`,
        rec.evidence, origin));
    if (rec.inSitemap && /noindex/i.test(rec.metaRobots || ''))
      issues.push(makeIssue('sitemap-noindex', 'high', rec.url,
        `${rec.url} is in the sitemap but has meta robots "${rec.metaRobots}"`, rec.evidence, origin));
    if (rec.inSitemap && !rec.robotsAllowed)
      issues.push(makeIssue('sitemap-blocked', 'high', rec.url,
        `${rec.url} is in the sitemap but blocked by robots.txt (${rec.robotsRule})`, rec.evidence, origin));
    if (!rec.inSitemap && !rec.robotsAllowed && (linkSources.get(rec.url) || []).length)
      issues.push(makeIssue('robots-blocked-linked', 'medium', rec.url,
        `${rec.url} is linked internally but blocked by robots.txt (${rec.robotsRule})`, rec.evidence, origin));
    if (rec.inSitemap && rec.inlinks === 0 && rec.url !== start && rec.status === 200)
      issues.push(makeIssue('orphan', 'medium', rec.url,
        `Orphan page: ${rec.url} is in the sitemap but no crawled page links to it`,
        `${rec.url} — in sitemap, inlinks 0, depth ${rec.depth}`, origin));
    if (rec.depth >= 4 && rec.status === 200)
      issues.push(makeIssue('deep-page', 'low', rec.url,
        `Deep page: ${rec.url} is ${rec.depth} clicks from the start URL`,
        `${rec.url} — crawl depth ${rec.depth}, inlinks ${rec.inlinks}`, origin));
    if (rec.status === 200 && rec.bytes > 10240 && !rec.compressed)
      issues.push(makeIssue('no-compression', 'medium', rec.url,
        `${rec.url} served ${rec.bytes} bytes of HTML with no gzip/brotli compression`,
        rec.evidence, origin));
    if (rec.schema) for (const si of rec.schema.issues)
      issues.push(makeIssue('schema-issue', si.severity, rec.url, si.message, si.message, origin));
  }
  for (const si of sitemapIssues)
    issues.push(makeIssue('sitemap-issue', si.severity, si.url || origin + '/sitemap.xml', si.message, si.message, origin));
  for (const ri of robots.issues)
    issues.push(makeIssue('robots-issue', ri.severity, origin + '/robots.txt', ri.message, ri.message, origin));
  const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
  issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || a.url.localeCompare(b.url));

  // 6. Assemble the site result in the same shape as auditSite/auditRemoteSite
  //    so every report format (MD/HTML/JSON/CSV/CI/drift) works unchanged.
  const urls = [...records.values()].sort((a, b) => a.depth - b.depth || a.url.localeCompare(b.url))
    .map(({ audit, html, headers, ...rest }) => rest);
  const pages = [...records.values()].filter(r => r.audit && normalizeUrl(r.finalUrl) === r.url).map(r => {
    let path; try { path = new URL(r.finalUrl).pathname; } catch { path = r.url; }
    return { path, url: r.url, score: r.audit.score, checks: r.audit.checks,
      topFixes: r.audit.topFixes, brokenLinks: [], hreflangs: r.audit.hreflangs,
      title: r.audit.title, description: r.audit.description,
      status: r.status, depth: r.depth, inlinks: r.inlinks, indexable: r.indexable, canonical: r.canonical,
      ...(includeHtml?{html:r.html||'',headers:r.headers||{}}:{}) };
  });
  if (!pages.length && ![...records.values()].some(r => r.status != null))
    throw new Error(`Could not crawl any page from ${startUrl}${[...records.values()][0]?.error ? `: ${[...records.values()][0].error}` : ''}`);

  const byCheck = id => issues.filter(i => i.check === id);
  const siteCheck = (id, weight, list, passDetail, fix) => ({
    id, weight, severity: weight >= 6 ? 'high' : weight >= 3 ? 'medium' : 'low',
    status: list.length ? 'fail' : 'pass',
    detail: list.length ? `${list.length} issue(s): ${list.slice(0, 3).map(i => i.problem).join('; ')}${list.length > 3 ? ` (+${list.length - 3} more in the crawl section)` : ''}` : passDetail,
    fix });
  const isCanonicalisedVariant = pg => { try { const u=new URL(pg.url), c=new URL(pg.canonical||pg.url); return (u.search&&!c.search&&u.origin===c.origin&&u.pathname===c.pathname)||(c.href.replace(/\/$/,'')!==u.href.replace(/\/$/,'')&&pages.some(q=>q.url.replace(/\/$/,'')===c.href.replace(/\/$/,''))); } catch { return false; } };
  const dupes = key => {
    const map = new Map();
    for (const pg of pages) { if (isCanonicalisedVariant(pg)) continue; const v = (pg[key] || '').trim().toLowerCase(); if (!v) continue;
      if (!map.has(v)) map.set(v, []); map.get(v).push(pg.path); }
    return [...map.entries()].filter(([, ps]) => ps.length > 1).map(([value, ps]) => ({ value, pages: ps }));
  };
  const duplicateTitles = dupes('title'), duplicateDescriptions = dupes('description');
  const brokenLinks = issues.filter(i => i.id === 'broken-internal-link')
    .flatMap(i => (linkSources.get(i.url) || []).map(src => ({ page: src, href: i.url })));
  let siteChecks = [
    siteCheck('crawl-status', 8, byCheck('crawl-status'),
      `all ${records.size} crawled URLs fetched without HTTP errors`,
      'Restore error pages (200) or 301 them to the closest live page; update internal links and the sitemap.'),
    siteCheck('crawl-redirects', 6, byCheck('crawl-redirects'),
      'no redirect chains longer than 1 hop and no loops',
      'Collapse every redirect chain to a single hop straight to the final URL; break loops at the server rule.'),
    siteCheck('crawl-indexability', 8, byCheck('crawl-indexability'),
      'no sitemap/linked URL is robots-blocked or noindex (meta or X-Robots-Tag)',
      'Per URL: remove the block to index it, or remove it from sitemap/internal links to hide it — never both signals.'),
    siteCheck('crawl-canonical-chain', 6, byCheck('crawl-canonical-chain'),
      'every canonical points directly at a final indexable 200 URL (no chains/loops)',
      'Point each canonical directly at the final indexable URL, never a redirect/error/noindex page.'),
    siteCheck('crawl-orphans', 4, byCheck('crawl-orphans'),
      'no orphan sitemap pages and no pages deeper than 3 clicks',
      'Link orphan/deep pages from related hub pages with descriptive anchors, or remove them from the sitemap.'),
    siteCheck('crawl-compression', 3, byCheck('crawl-compression'),
      'HTML responses are gzip/brotli compressed',
      'Enable gzip/brotli for text/html at your host/CDN.'),
    siteCheck('sitemap-deep', 6, byCheck('sitemap-deep'),
      `sitemap valid: ${sitemapSet.size} URL(s) from ${sitemapsSeen.length} file(s), no duplicates/invalid entries`,
      'Regenerate the sitemap with only canonical indexable 200 URLs; fix lastmod/priority/changefreq.'),
    siteCheck('robots-deep', 5, byCheck('robots-deep'),
      'robots.txt parses cleanly, Sitemap lines absolute, no search crawler blocked',
      'Fix malformed robots.txt lines; Sitemap: must be an absolute URL; unblock search crawlers.'),
    siteCheck('schema-deep', 4, byCheck('schema-deep'),
      'structured data has its required fields; no deprecated types',
      'Add missing required schema fields with true facts; remove deprecated types.'),
    { id: 'duplicate-titles', weight: 6, severity: 'high',
      status: duplicateTitles.length ? 'fail' : 'pass',
      detail: duplicateTitles.length ? duplicateTitles.map(d => `"${d.value}" on ${d.pages.join(', ')}`).join('; ') : 'all titles unique',
      fix: 'Give every page a unique title.' },
    { id: 'duplicate-descriptions', weight: 4, severity: 'medium',
      status: duplicateDescriptions.length ? 'fail' : 'pass',
      detail: duplicateDescriptions.length ? duplicateDescriptions.map(d => `same description on ${d.pages.join(', ')}`).join('; ') : 'all descriptions unique',
      fix: 'Give every page a unique meta description.' },
    { id: 'broken-internal-links', weight: 7, severity: 'high',
      status: brokenLinks.length ? 'fail' : 'pass',
      detail: brokenLinks.length ? brokenLinks.slice(0, 5).map(b => `${b.page} -> ${b.href}`).join('; ') : 'all internal links resolve',
      fix: 'Fix or remove internal links that point to pages that do not exist.' },
  ];
  if (config) siteChecks = applyConfigToChecks(siteChecks, config, { pagePath: '(site-wide)', custom: false });
  for (const c of siteChecks) if (!c.evidence) c.evidence = `crawl of ${origin} (${records.size} URLs) — observed: ${c.detail}`;
  attachSolutions(siteChecks, { base: origin, target: start });
  attachProof(siteChecks, '(site-wide)');

  const avg = pages.length ? pages.reduce((a, p) => a + p.score, 0) / pages.length : 0;
  const rawScore = Math.round(avg * 0.85 + scoreOf(siteChecks) * 0.15);
  const critical = criticalSummary(pages, siteChecks);
  const score = critical.length ? Math.min(rawScore, CRITICAL_SCORE_CAP) : rawScore;
  const fixCounts = new Map();
  for (const pg of pages) for (const f of pg.topFixes) {
    const cur = fixCounts.get(f.id) || { ...f, pages: 0, affectedPages: [] }; cur.pages++;
    if (cur.affectedPages.length < 5) cur.affectedPages.push(pg.path); fixCounts.set(f.id, cur);
  }
  const siteFailIds = new Set(siteChecks.filter(c => c.status === 'fail').map(c => c.id));
  const topFixes = [...siteChecks.filter(c => c.status === 'fail').map(c => ({ ...c, pages: pages.length })),
    ...[...fixCounts.values()].filter(f => !siteFailIds.has(f.id))
      .sort((a, b) => b.weight * b.pages - a.weight * a.pages)].slice(0, 10).map(enrichFix);
  const allChecks = [...pages.flatMap(pg => pg.checks), ...siteChecks];

  const recList = [...records.values()];
  const summary = {
    crawled: recList.length,
    ok: recList.filter(r => r.status === 200).length,
    errors: recList.filter(r => (r.status != null && r.status >= 400) || (r.error && r.status == null && r.robotsAllowed)).length,
    redirects: recList.filter(r => r.redirectChain.length > 0).length,
    indexable: recList.filter(r => r.indexable).length,
    orphans: issues.filter(i => i.id === 'orphan').length,
    deep: recList.filter(r => r.depth >= 4 && r.status === 200).length,
    blocked: recList.filter(r => r.blocked || !r.robotsAllowed).length,
    sitemapUrls: sitemapSet.size, sitemaps: sitemapsSeen.length,
    externalLinks, truncated: queued.size >= maxPages,
    issues: issues.length,
    criticalIssues: issues.filter(i => i.severity === 'critical').length,
  };
  // Crawl health: share of crawled URLs with no issue, weighted down by
  // critical/high issues. A checklist number, not a ranking claim.
  const badUrls = new Set(issues.map(i => i.url).filter(u => records.has(u)));
  const health = recList.length
    ? Math.max(0, Math.round(100 * (1 - badUrls.size / Math.max(recList.length, 1))
        - summary.criticalIssues * 5))
    : 0;

  return { site: true, remote: true, score, critical,
    pageCount: pages.length, totalPages: recList.length, capped: summary.truncated,
    readiness: rankingReadiness(allChecks), engines: engineReadiness(allChecks),
    pages, siteChecks, duplicateTitles, duplicateDescriptions, brokenLinks,
    topFixes, checks: siteChecks, ignoredPages: ignoredUrls,
    crawl: { health, summary, urls, issues,
      options: { maxPages, maxDepth, concurrency, delayMs: effectiveDelay,
        timeoutMs, maxBytes, respectRobots, allowPrivate },
      sitemap: { files: sitemapsSeen, urls: [...sitemapSet], issues: sitemapIssues },
      robots: { present: robots.present, sitemaps: robots.sitemaps, issues: robots.issues,
        blockedSearch: robots.blockedSearch || [], blockedAi: robots.blockedAi || [],
        crawlDelay: crawlDelaySec ?? null } } };
}
