// Mendserp v2.0 — URL-only zero-input audit.
// One URL in, full SEO+GEO+technical report out: preflight, auto-discovery,
// smart crawl, deep analyzers, generated fix files, scoring + roadmap.
// Honesty: nothing here invents backlinks, volume, rank, traffic or field
// data — those are listed in excludedChecks (import/BYOK only).
import { connect as tlsConnect } from 'node:tls';
import { safeFetch, parseHtml, mapLimit, isUtilityPath, MENDSERP_VERSION, escapeHtml } from './seo.mjs';
import { crawlSite, parseRobots, robotsAllows, extractJsonLd } from './crawl.mjs';
import { extractPage, buildLinkGraph, analyzeContent, analyzeImages, combineIntel, linkSuggestions } from './intel.mjs';
import { analyzeAccessibility, analyzeLocalEcommerce, analyzeSecurityHeaders, generateLlmsTxt, validateLlmsTxt } from './depth.mjs';
import { analyzeCitability, analyzeAssets } from './logs-ai.mjs';
import { analyzeKeywordSuggestions } from './keywords.mjs';
import { analyzeAllSuite, generateFiles, roadmap as buildRoadmap } from './suite.mjs';
import { enrichIssueGuide, enrichIssueGuides } from './guide.mjs';
import { analyzeSecurityFull, quickWins, schemaV2, SCHEMA_VERSION } from './phase-a.mjs';
import { analyzePhaseB, renderPhaseBMarkdown, businessOwnerSummary } from './phase-b.mjs';

export const AUTO_VERSION = '2.2.0';
export const EXCLUDED_CHECKS = [
  { id: 'backlinks', name: 'Backlink profile & link gap', why: 'Needs a backlink index; no public URL exposes it.', how: 'Import an Ahrefs/Semrush/GSC CSV: mendserp intel backlinks export.csv' },
  { id: 'keyword-volume-rank', name: 'Keyword search volume & live rank tracking', why: 'Needs a keyword database / rank tracker; Mendserp never invents volume.', how: 'Import GSC/Bing CSV (intel keywords --search) or a rank export (intel ranks).' },
  { id: 'analytics', name: 'GA4 traffic, conversion & content ROI', why: 'Analytics data is private to the owner account.', how: 'Import an analytics CSV: mendserp intel analytics export.csv' },
  { id: 'server-logs', name: 'Server access logs & real bot hits', why: 'Log files live on the server, not at a public URL.', how: 'Run locally: mendserp intel logs access.log (never uploaded).' },
  { id: 'crux-field', name: 'CrUX field Core Web Vitals (real users)', why: 'Field data needs the PageSpeed Insights API.', how: 'BYOK: MENDSERP_PSI_KEY=… mendserp audit <url> --cwv --psi' },
  { id: 'ai-share-of-voice', name: 'AI consumer UI share-of-voice / citations', why: 'Consumer AI answers are not exposed at the site URL.', how: 'Import a citation export or BYOK provider: intel citations / byok.' },
  { id: 'migration-map', name: 'Migration old→new redirect mapping', why: 'Needs the old and new URL lists.', how: 'mendserp intel migration old.txt new.txt' },
];

const issue = (id, severity, page, problem, evidence, why, solution, steps, verify) =>
  enrichIssueGuide({ id, severity, page, url: page, problem, evidence, why, exactSolution: solution, solution, steps, verify });

export function detectFrameworkAuto(html = '', headers = {}) {
  const h = String(html), server = String(headers.server || headers['x-powered-by'] || '');
  if (/wp-content|wp-includes|wordpress/i.test(h)) return 'WordPress';
  if (/cdn\.shopify\.com|Shopify\.theme/i.test(h)) return 'Shopify';
  if (/_next\/static|__NEXT_DATA__/i.test(h)) return 'Next.js';
  if (/_nuxt\/|__NUXT__/i.test(h)) return 'Nuxt';
  if (/astro-island|_astro\//i.test(h)) return 'Astro';
  if (/hugo/i.test(h) || /hugo/i.test(server)) return 'Hugo';
  if (/ng-version|<app-root/i.test(h)) return 'Angular';
  if (/\/assets\/[^"']+-[\w-]{6,}\.(?:js|mjs)/i.test(h)) return 'Vite SPA';
  return 'Static';
}

export function soft404Verdict({ status, html = '', url = '' } = {}) {
  if (status !== 200) return { soft404: false, evidence: `probe returned HTTP ${status} (correct for a missing page)` };
  const text = String(html).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ');
  const p = parseHtml(html);
  const notFound = /\b(404|not found|page (?:not found|doesn'?t exist|does not exist)|no longer available)\b/i.test(`${p.title || ''} ${p.h1.join(' ')} ${text.slice(0, 2000)}`);
  return { soft404: notFound, evidence: notFound
    ? `missing-page probe ${url} returned HTTP 200 with "not found" content (title: "${p.title || ''}") — a soft 404`
    : `missing-page probe ${url} returned HTTP 200 without not-found wording (may be a SPA catch-all; verify manually)` };
}

export function indexabilityMatrix(records, { robots = null, sitemapUrls = new Set() } = {}) {
  return records.map(r => {
    const robotsVerdict = robots ? robotsAllows(robots, r.url) : { allowed: r.robotsAllowed !== false, rule: r.robotsRule || null };
    const metaNoindex = /noindex/i.test(r.metaRobots || '');
    const xNoindex = /noindex/i.test(r.xRobotsTag || '');
    const utility = isUtilityPath(r.url);
    const canonicalSelf = !r.canonical || r.canonical.replace(/\/$/, '') === String(r.finalUrl || r.url).replace(/\/$/, '');
    const conflicts = [];
    if (sitemapUrls.has(r.url) && (metaNoindex || xNoindex)) conflicts.push('in sitemap but noindex');
    if (sitemapUrls.has(r.url) && !robotsVerdict.allowed) conflicts.push('in sitemap but robots-blocked');
    if (!robotsVerdict.allowed && (metaNoindex || xNoindex)) conflicts.push('robots-blocked page also carries noindex (crawlers cannot read it)');
    if (!canonicalSelf && (metaNoindex || xNoindex)) conflicts.push('canonicalised elsewhere AND noindex (pick one signal)');
    let verdict;
    if (r.status != null && r.status >= 400) verdict = 'error';
    else if (!robotsVerdict.allowed) verdict = 'blocked-by-robots';
    else if (metaNoindex || xNoindex) verdict = utility ? 'intentional-noindex-utility' : 'noindex';
    else if (!canonicalSelf) verdict = 'canonicalised-elsewhere';
    else if (r.redirectChain?.length) verdict = 'redirect';
    else verdict = 'indexable';
    return { url: r.url, status: r.status ?? null, verdict, utility,
      robots: { allowed: robotsVerdict.allowed, rule: robotsVerdict.rule },
      metaRobots: r.metaRobots || null, xRobotsTag: r.xRobotsTag || null,
      canonical: r.canonical || null, canonicalSelf, inSitemap: sitemapUrls.has(r.url), conflicts };
  });
}

export function schemaGraph(pages) {
  const defined = new Map(), refs = [], types = {}, issues = [];
  const walk = (node, page) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(n => walk(n, page));
    const t = [].concat(node['@type'] || []).filter(Boolean);
    for (const x of t) types[x] = (types[x] || 0) + 1;
    if (node['@id']) {
      const id = String(node['@id']);
      if (t.length) {
        const prev = defined.get(id);
        if (prev && prev.type !== t[0]) issues.push(issue('schema-id-conflict', 'medium', page,
          `@id ${id} is defined as ${prev.type} on ${prev.page} and ${t[0]} on ${page}`,
          `@id ${id}: ${prev.type} (${prev.page}) vs ${t[0]} (${page})`,
          'One @id must be one entity; conflicting types confuse search/AI parsers.',
          `Use one stable @id per entity, e.g. {"@type":"Organization","@id":"[origin]/#organization","name":"[real name]","url":"[origin]/"}`,
          ['Pick the canonical type for this @id.', 'Make every page emit the same definition or reference it only.', 'Deploy.'],
          'Re-run Mendserp; schemaGraph has no @id conflicts.'));
        else if (!prev) defined.set(id, { type: t[0], page });
      } else refs.push({ id, page });
    }
    for (const [k, v] of Object.entries(node)) if (k !== '@id') walk(v, page);
  };
  for (const pg of pages) for (const block of extractJsonLd(pg.html || '')) {
    try { walk(JSON.parse(block), pg.url); } catch { /* schema-deep already reports invalid JSON */ }
  }
  for (const r of refs) if (!defined.has(r.id))
    issues.push(issue('schema-id-dangling', 'low', r.page,
      `Schema @id reference ${r.id} on ${r.page} is never defined on any crawled page`,
      `${r.page} references {"@id":"${r.id}"} with no definition in the crawl`,
      'Dangling @id references cannot be resolved into an entity graph.',
      `Define it once (usually on the homepage): {"@context":"https://schema.org","@type":"Organization","@id":"${r.id}","name":"[real name]","url":"[origin]/"}`,
      ['Add the definition with true facts.', 'Keep the @id identical everywhere.', 'Deploy.'],
      'Re-run Mendserp; no dangling @id references.'));
  return { types, definedIds: [...defined.entries()].map(([id, v]) => ({ id, ...v })),
    references: refs.length, issues: enrichIssueGuides(issues) };
}

async function tlsInfo(hostname, { allowPrivate = false, injected = false } = {}) {
  if (injected || allowPrivate) return { checked: false, note: 'TLS check skipped (injected transport or allow-private)' };
  return new Promise(resolve => {
    const sock = tlsConnect({ host: hostname, port: 443, servername: hostname, timeout: 8000 }, () => {
      const cert = sock.getPeerCertificate();
      sock.end();
      resolve({ checked: true, authorized: sock.authorized, validFrom: cert.valid_from || null,
        validTo: cert.valid_to || null, issuer: cert.issuer?.O || cert.issuer?.CN || null,
        daysLeft: cert.valid_to ? Math.round((new Date(cert.valid_to) - Date.now()) / 86400000) : null });
    });
    sock.on('error', e => resolve({ checked: true, error: e.message }));
    sock.on('timeout', () => { sock.destroy(); resolve({ checked: true, error: 'TLS handshake timed out' }); });
  });
}

export async function autoAudit(rawUrl, {
  maxPages = 50, maxDepth = 3, lang = 'en', render = 'auto', timeoutMs = 30000,
  allowPrivate = false, fetchImpl = globalThis.fetch, lookupImpl = null, config = null,
  userAgent = undefined, externalLimit = 50, now = new Date(), securityConsent = false,
} = {}) {
  let start; try { start = new URL(rawUrl); } catch { throw new Error(`Not a valid URL: ${rawUrl}`); }
  if (!/^https?:$/.test(start.protocol)) throw new Error(`URL must start with http:// or https://: ${rawUrl}`);
  const injected = fetchImpl !== globalThis.fetch;
  const fo = { fetchImpl, lookupImpl, allowPrivate, timeoutMs: Math.min(timeoutMs, 30000), ...(userAgent ? { userAgent } : {}) };
  const phases = [];

  // Phase 1 — preflight: variants + TLS + headers
  const variants = [];
  const hosts = [...new Set([start.hostname, start.hostname.startsWith('www.') ? start.hostname.slice(4) : 'www.' + start.hostname])];
  for (const scheme of ['https:', 'http:']) for (const host of hosts) {
    const u = `${scheme}//${host}${start.pathname}${start.search}`;
    if (u === start.href && variants.length) continue;
    const r = await safeFetch(u, { ...fo, maxBytes: 65536 });
    variants.push({ url: u, status: r.status, finalUrl: r.finalUrl, redirects: r.redirectChain.length, error: r.error || null });
  }
  const home = await safeFetch(start.href, fo);
  if (!home.ok && home.status == null) throw new Error(`Could not fetch ${rawUrl}: ${home.error || 'unreachable'}`);
  const finalUrl = home.finalUrl || start.href;
  const origin = new URL(finalUrl).origin;
  const tls = finalUrl.startsWith('https:') ? await tlsInfo(new URL(finalUrl).hostname, { allowPrivate, injected }) : { checked: false, note: 'site is not HTTPS' };
  phases.push({ phase: 1, name: 'URL normalization & preflight', variants, tls, headers: home.headers || {} });

  // Phase 2 — auto-discovery
  const discover = async (path, maxBytes = 1048576) => {
    const r = await safeFetch(origin + path, { ...fo, maxBytes });
    return { path, url: origin + path, status: r.status, present: r.ok, bytes: r.bytes,
      contentType: r.contentType, body: r.ok ? r.body : null, error: r.ok ? null : (r.error || `HTTP ${r.status}`) };
  };
  const [robotsF, sitemapF, llmsF, llmsFullF, manifestF, webmanifestF, securityF] = await Promise.all([
    discover('/robots.txt'), discover('/sitemap.xml'), discover('/llms.txt'), discover('/llms-full.txt'),
    discover('/manifest.json'), discover('/site.webmanifest'), discover('/.well-known/security.txt')]);
  const manifest = manifestF.present ? manifestF : webmanifestF;
  let manifestJson = null; try { manifestJson = manifest.body ? JSON.parse(manifest.body) : null; } catch {}
  const homeParsed = parseHtml(home.body || '');
  const siteFiles = {
    robots: { status: robotsF.status, present: robotsF.present, url: robotsF.url },
    sitemap: { status: sitemapF.status, present: sitemapF.present, url: sitemapF.url },
    llms: { status: llmsF.status, present: llmsF.present, url: llmsF.url },
    llmsFull: { status: llmsFullF.status, present: llmsFullF.present, url: llmsFullF.url },
    manifest: { status: manifest.status, present: manifest.present, url: manifest.url, validJson: !!manifestJson, name: manifestJson?.name || manifestJson?.short_name || null },
    securityTxt: { status: securityF.status, present: securityF.present, url: securityF.url },
    favicon: { present: homeParsed.favicon, sizesDeclared: homeParsed.faviconSizes },
  };
  phases.push({ phase: 2, name: 'Auto-discovery', siteFiles });

  // Phase 3 — smart crawl + framework + render diff (auto)
  const crawl = await crawlSite(finalUrl, { maxPages, maxDepth, timeoutMs: Math.min(timeoutMs, 30000),
    allowPrivate, fetchImpl, lookupImpl, config, includeHtml: true, userAgent });
  const framework = detectFrameworkAuto(home.body || '', home.headers || {});
  let renderDiff = null;
  if (render === 'auto' || render === true) {
    try {
      const { renderWithChrome, diffRendered } = await import('./render.mjs');
      const rendered = await renderWithChrome(finalUrl, { timeoutMs: Math.min(timeoutMs, 30000) });
      renderDiff = rendered.available ? { available: true, ...diffRendered(home.body || '', rendered.html) }
        : { available: false, error: rendered.error || 'no Chrome/Chromium found — rendered diff skipped, served HTML graded' };
    } catch (e) { renderDiff = { available: false, error: e.message }; }
  }
  phases.push({ phase: 3, name: 'Smart crawl & framework fingerprinting', framework,
    pagesCrawled: crawl.crawl.summary.crawled, render: renderDiff ? { available: renderDiff.available } : 'off' });

  const htmlPages = crawl.pages.filter(p => p.html);
  const pages = htmlPages.map(p => ({ ...extractPage(p.html, p.url), html: p.html, status: p.status, depth: p.depth, inlinks: p.inlinks }));
  for (const pg of pages) { pg.ogSiteName = parseHtml(pg.html).ogSiteName; }

  // Soft-404 probe (random missing path)
  const probePath = `/mendserp-not-found-probe-${Math.random().toString(36).slice(2, 10)}`;
  const probe = await safeFetch(origin + probePath, { ...fo, maxBytes: 262144 });
  const soft404 = { probeUrl: origin + probePath, status: probe.status, ...soft404Verdict({ status: probe.status, html: probe.body || '', url: origin + probePath }) };

  // External link check (capped, SSRF-guarded, polite)
  const externalUrls = [...new Set(pages.flatMap(pg => (pg.anchors || []).map(a => {
    try { const u = new URL(a.href, pg.url); return /^https?:$/.test(u.protocol) && u.origin !== origin ? u.href.split('#')[0] : null; } catch { return null; }
  }).filter(Boolean)))];
  const externalChecked = await mapLimit(externalUrls.slice(0, externalLimit), 4, async u => {
    const r = await safeFetch(u, { ...fo, maxBytes: 16384, timeoutMs: Math.min(timeoutMs, 10000) });
    return { url: u, status: r.status, ok: r.ok, error: r.ok ? null : (r.error || `HTTP ${r.status}`), blocked: !!r.blocked };
  });
  const brokenExternal = externalChecked.filter(x => !x.ok && !x.blocked && (x.status == null || x.status >= 400));

  // Phase 4 — deep analyzers (zero-input)
  const graph = buildLinkGraph(pages);
  const intelParts = [graph, analyzeContent(pages), analyzeImages(pages),
    analyzeAccessibility(pages), analyzeLocalEcommerce(pages),
    analyzeSecurityHeaders({ url: finalUrl, headers: home.headers || {}, status: home.status }),
    analyzeCitability(pages, { htmlByUrl: Object.fromEntries(pages.map(p => [p.url, p.html])),
      robotsTxt: robotsF.body, llmsTxt: llmsF.body }),
    analyzeKeywordSuggestions(pages), analyzeAllSuite(pages, { base: origin, auditPages: crawl.pages })];
  const intel = combineIntel(intelParts);
  const assets = analyzeAssets({ html: home.body || '', resources: [], pageUrl: finalUrl });
  const matrix = indexabilityMatrix(crawl.crawl.urls, { robots: parseRobots(robotsF.body), sitemapUrls: new Set(crawl.crawl.sitemap.urls) });
  const schema = schemaGraph(pages);
  const suggestions = linkSuggestions(pages, graph);
  phases.push({ phase: 4, name: 'Deep analyzers', analyzers: intelParts.map(p => p.kind), soft404, externalLinks: { found: externalUrls.length, checked: externalChecked.length, broken: brokenExternal.length } });

  // Phase 5 — generators (dry-run content, never written here)
  const gen = generateFiles(pages, { base: origin, siteName: siteFiles.manifest.name || undefined });
  const generated = {
    robotsTxt: robotsF.present ? null : `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
    sitemapXml: sitemapF.present ? null : (gen.files.find(f => f.path.endsWith('sitemap.xml'))?.content || null),
    llmsTxt: llmsF.present ? null : generateLlmsTxt(pages, { base: origin }),
    llmsFullTxt: llmsFullF.present ? null : (gen.files.find(f => f.path.endsWith('llms-full.txt'))?.content || null),
    files: gen.files,
  };
  if (llmsF.present) siteFiles.llms.validation = validateLlmsTxt(llmsF.body, { knownUrls: pages.map(p => p.url) }).summary || null;
  phases.push({ phase: 5, name: 'Auto-generation & fix snippets', generated: Object.keys(generated).filter(k => generated[k]) });

  // Issues: crawl + intel + auto-specific, all with full guide
  const autoIssues = [];
  if (soft404.soft404) autoIssues.push(issue('soft-404', 'high', soft404.probeUrl,
    `Soft 404: missing pages return HTTP 200 (${soft404.probeUrl})`, soft404.evidence,
    'Search engines may index empty/error pages and waste crawl budget; real 404s should say so.',
    'Return HTTP 404 (or 410 for removed content) for URLs that do not exist; keep the helpful not-found page body.',
    ['Find the catch-all route / fallback handler.', 'Set its status to 404 while keeping the design.', 'Deploy and re-probe a random missing URL.'],
    'curl -I [origin]/definitely-missing returns 404; Mendserp soft-404 probe passes.'));
  for (const b of brokenExternal.slice(0, 20)) autoIssues.push(issue('broken-external-link', 'medium', b.url,
    `Broken external link: ${b.url} (${b.error})`, `${b.url} — ${b.error}`,
    'Dead outbound links frustrate visitors and weaken trust signals.',
    `Update or remove the link to ${b.url}; link the current canonical source instead.`,
    ['Find pages linking to it (search your content for the URL).', 'Replace with the live source or remove the link.', 'Deploy.'],
    'Re-run Mendserp; the external link returns 200.'));
  for (const m of matrix.filter(x => x.conflicts.length)) autoIssues.push(issue('indexability-conflict', 'high', m.url,
    `Conflicting indexability signals on ${m.url}: ${m.conflicts.join('; ')}`,
    `${m.url} verdict=${m.verdict}, robots=${m.robots.allowed ? 'allowed' : m.robots.rule}, meta=${m.metaRobots || 'none'}, X-Robots-Tag=${m.xRobotsTag || 'none'}, canonical=${m.canonical || 'none'}, inSitemap=${m.inSitemap}`,
    'Contradictory signals make engines guess; the page may drop out or stay indexed against your intent.',
    'Pick ONE intent per URL: indexable (in sitemap, allowed, self-canonical, no noindex) or hidden (noindex, out of sitemap, not internally linked).',
    ['Decide index or hide for this URL.', 'Align robots/meta/X-Robots-Tag/canonical/sitemap to that one intent.', 'Deploy.'],
    'Re-run Mendserp; indexability matrix shows no conflicts for this URL.'));
  if (!finalUrl.startsWith('https:')) autoIssues.push(issue('no-https', 'critical', finalUrl,
    `Site is not served over HTTPS: ${finalUrl}`, `final URL ${finalUrl}`,
    'HTTPS is a ranking/trust baseline; browsers warn on http pages.',
    'Enable HTTPS at the host/CDN and 301 http→https for every URL.',
    ['Turn on the TLS certificate.', 'Force https redirects.', 'Update canonicals/sitemap to https.'],
    'mendserp audit shows https final URL and TLS days-left.'));
  if (tls.checked && tls.daysLeft != null && tls.daysLeft < 30) autoIssues.push(issue('tls-expiring', 'high', finalUrl,
    `TLS certificate expires in ${tls.daysLeft} day(s) (${tls.validTo})`, `issuer ${tls.issuer || 'unknown'}, valid to ${tls.validTo}`,
    'An expired certificate takes the whole site offline for visitors.',
    'Renew the certificate and enable auto-renewal (ACME/Let’s Encrypt or host setting).',
    ['Renew now.', 'Enable auto-renew.', 'Verify the new expiry date.'],
    'Re-run Mendserp; TLS days-left is comfortably above 30.'));
  const security = await analyzeSecurityFull({ url: finalUrl, headers: home.headers || {},
    html: home.body || '', tls, consent: securityConsent, fetchImpl, allowPrivate, lookupImpl,
    skipDns: injected });
  const phaseB = analyzePhaseB({ pages, url: finalUrl, html: home.body || '', headers: home.headers || {},
    framework, llmsPresent: siteFiles.llms.present, robotsTxt: robotsF.body || '', tls, security, now });
  const allIssues = enrichIssueGuides([...(crawl.crawl.issues || []), ...(intel.issues || []), ...schema.issues, ...autoIssues, ...phaseB.issues,
    ...security.issues.filter(i => !String(i.id).startsWith('security-') || ['security-mixed-content','security-exposed-file','security-spf-missing','security-dmarc-missing','security-dkim-not-found'].includes(i.id)),
    ...(renderDiff?.issue ? [renderDiff.issue] : [])]);
  const priority = quickWins(allIssues);

  // Phase 6 — scoring & roadmap
  const readiness = crawl.readiness || {};
  const healthOf = kind => intelParts.find(p => p.kind === kind)?.health ?? null;
  const scores = {
    overall: crawl.score,
    technical: readiness.Technical ?? null, content: readiness.Content ?? null,
    authority: readiness.Authority ?? null, aiSearch: readiness['AI-search'] ?? null,
    performance: assets?.health ?? null, accessibility: healthOf('a11y'),
    security: security.score, securityGrade: security.grade, crawlHealth: crawl.crawl.health,
    perEngine: crawl.engines || {},
  };
  const road = buildRoadmap(allIssues.map(i => ({ ...i, health: undefined })));
  phases.push({ phase: 6, name: 'Scoring & reporting', scores });

  const resultObj = {
    ...crawl, auto: true, engineVersion: MENDSERP_VERSION, schemaVersion: SCHEMA_VERSION,
    security, priority, phaseB,
    meta: { targetUrl: rawUrl, finalUrl, origin, detectedFramework: framework,
      crawledAt: now.toISOString(), pagesCrawled: crawl.crawl.summary.crawled, engineVersion: MENDSERP_VERSION, lang },
    phases, siteFiles: { ...siteFiles, generated },
    indexability: matrix, soft404, externalLinks: { found: externalUrls.length, checked: externalChecked, broken: brokenExternal },
    graph: { depth: graph.summary || null, orphans: (graph.nodes||[]).filter(n=>n.orphan), linkScores: graph.nodes || [], anchors: graph.anchors || null, suggestions },
    schemaGraph: schema, intel, assets, renderDiff,
    issues: allIssues,
    roadmap: { quickWins: road.quickWins || road.tasks?.filter(t => t.effort === 'quick') || [],
      tasks: road.tasks || [], next3Steps: (crawl.topFixes || []).slice(0, 3).map(f => f.problem || f.detail || f.id) },
    excludedChecks: EXCLUDED_CHECKS, scores,
    pages: crawl.pages.map(({ html, headers, ...rest }) => rest),
  };
  resultObj.businessOwner = businessOwnerSummary(resultObj, phaseB);
  resultObj.schemaV2 = schemaV2(resultObj, rawUrl);
  return resultObj;
}

const bar = pct => pct == null ? '—' : `${'█'.repeat(Math.round(pct / 5))}${'░'.repeat(20 - Math.round(pct / 5))} ${pct}%`;
export function renderAutoMarkdown(result, target = '') {
  const m = result.meta, s = result.scores;
  const lines = [`# Mendserp v2 URL-only audit — ${target || m.finalUrl}`, '',
    `Framework: **${m.detectedFramework}** · Pages crawled: **${m.pagesCrawled}** · ${m.crawledAt}`, '',
    '## Visual summary', '```text',
    `Overall        ${bar(s.overall)}`, `Technical      ${bar(s.technical)}`,
    `Content        ${bar(s.content)}`, `Authority      ${bar(s.authority)}`,
    `AI-search      ${bar(s.aiSearch)}`, `Performance    ${bar(s.performance)}`,
    `Accessibility  ${bar(s.accessibility)}`, `Security       ${bar(s.security)} grade ${s.securityGrade || '-'}`, '```', '',
    '## Fix first (SEO Priority Score)',
    ...(result.priority?.fixFirst || []).map((g,n)=>`${n+1}. [${g.priority} · impact ${g.impact} · ~${g.fixMinutes} min · ${g.affectedCount} page(s)] ${g.problem}`),
    '', '## Fix in 10 minutes (Quick Wins)',
    ...((result.priority?.tenMinute || []).length ? result.priority.tenMinute.map(g=>`- ${g.problem} (~${g.fixMinutes} min)`) : ['- No sub-10-minute fixes found.']),
    '',
    '## Site files', ...Object.entries(result.siteFiles).filter(([k]) => k !== 'generated')
      .map(([k, v]) => `- ${k}: ${v.present ? 'present' : 'missing'}${v.status ? ` (HTTP ${v.status})` : ''}`), '',
    `Soft-404 probe: ${result.soft404.evidence}`,
    `External links: ${result.externalLinks.found} found, ${result.externalLinks.checked.length} checked, ${result.externalLinks.broken.length} broken`, '',
    ...(result.phaseB ? [renderPhaseBMarkdown(result.phaseB, result)] : []),
    '## Issues (Problem → Why → Exact Solution → A-to-Z steps → Code → Verify)'];
  for (const i of result.issues) lines.push('', `### [${i.severity}] ${i.problem}`,
    `- **Why:** ${i.why}`, `- **Exact Solution:** ${i.exactSolution}`,
    `- **Code example:**`, '```' + (i.codeExample?.language || 'text'), i.codeExample?.code || '', '```',
    '- **A-to-Z beginner steps:**', ...(i.beginnerSteps || []).map((x, n) => `  ${n + 1}. ${x}`),
    `- **Verify:** ${i.verify}`);
  lines.push('', '## Next 3 steps', ...result.roadmap.next3Steps.map((x, n) => `${n + 1}. ${x}`),
    '', '## Not checked from a URL alone (import / BYOK)', ...result.excludedChecks.map(x => `- **${x.name}:** ${x.why} ${x.how}`),
    '', '_A score is a checklist result, not a ranking guarantee._');
  return lines.join('\n') + '\n';
}
export function renderAutoHtml(result, target = '') {
  const md = renderAutoMarkdown(result, target);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mendserp audit — ${escapeHtml(target || result.meta.finalUrl)}</title><style>body{font-family:system-ui;max-width:900px;margin:2rem auto;padding:0 1rem;line-height:1.55}pre{white-space:pre-wrap;background:#111;color:#eee;padding:1rem;border-radius:8px;overflow:auto}</style></head><body><pre>${escapeHtml(md)}</pre></body></html>\n`;
}
