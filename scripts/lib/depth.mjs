// Mendserp v1.3 "Depth" analyzers (original implementation, zero deps).
//
//   #18 site-migration compare: old URLs vs new URLs + redirect map,
//       lost-URL detection, redirect verification evidence
//   #19 accessibility (static HTML) + security-headers depth
//   #20 local / e-commerce depth: NAP consistency, LocalBusiness and
//       Product schema, faceted-navigation + pagination handling
//   #21 404 / redirect monitor: broken URLs -> closest live suggestion
//       -> redirect map
//   #25 llms.txt generate + validate (honest: a discovery aid some AI
//       tools read; Google has said it does not use it for ranking)
//
// Same result shape as scripts/lib/intel.mjs so one renderer serves all:
//   { kind, title, health (0-100), summary, tables[], issues[], ...data }
// Every issue is Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify with a
// proof trace. Nothing is invented: redirect targets are either supplied
// by the user, observed live, or a clearly-labelled closest-match
// suggestion with its confidence; schema skeletons reuse only facts
// already on the page and mark the rest MANUAL.
import { enrichIssueGuide } from './guide.mjs';
import { decode, safeFetch } from './seo.mjs';
import { tokens, jaccard, anchorQuality, parseCsv } from './intel.mjs';
import { parseSitemap } from './crawl.mjs';

export const DEPTH_VERSION = '1.3.0';

const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
const sortIssues = issues => issues.sort((a, b) =>
  sevRank[a.severity] - sevRank[b.severity] ||
  String(a.page).localeCompare(String(b.page)) || a.id.localeCompare(b.id));
function makeIssue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem,
      exactChange: solution, why, verify } });
}
// Transparent health: start at 100, subtract per issue by severity,
// capped per check id so one repeated template flaw cannot zero a site.
const SEV_COST = { critical: 10, high: 6, medium: 3, low: 1 };
export function depthHealth(issues) {
  const perCheck = {};
  let cost = 0;
  for (const i of issues) {
    const c = SEV_COST[i.severity] ?? 1;
    perCheck[i.id] = (perCheck[i.id] || 0) + c;
    if (perCheck[i.id] <= 20) cost += c;
  }
  return Math.max(0, Math.min(100, 100 - cost));
}
const pct = (n, d) => d ? Math.round(100 * n / d) : 100;

// ------------------------------------------------------------ URL utils
// Identity for migration/404 work: pathname only, index.html folded to
// its folder, trailing slash folded (except root). Query strings are
// reported separately — a faceted variant is not a different page.
export function normalizePath(raw, base = 'https://mendserp.local') {
  try {
    const u = new URL(String(raw).trim(), base);
    let p = decodeURIComponent(u.pathname);
    p = p.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
    if (p.length > 1) p = p.replace(/\/+$/, '');
    return p || '/';
  } catch { return null; }
}
const pathTokens = p => new Set(tokens(String(p).replace(/[-_/]/g, ' ')));
export function levenshtein(a, b) {
  a = String(a).slice(0, 200); b = String(b).slice(0, 200);
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]; dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return dp[b.length];
}
// Closest live page for a lost/broken path: token overlap of the whole
// path + edit similarity of the last segment. Returns null below the
// confidence floor — Mendserp never guesses a redirect target.
export function closestMatch(rawPath, candidates, { floor = 0.35 } = {}) {
  const from = normalizePath(rawPath);
  if (!from) return null;
  const fromTokens = pathTokens(from);
  const fromLast = from.split('/').filter(Boolean).pop() || '';
  let best = null;
  for (const cand of candidates) {
    const to = normalizePath(typeof cand === 'string' ? cand : cand.url || cand.path);
    if (!to || to === from) continue;
    const toLast = to.split('/').filter(Boolean).pop() || '';
    const tokenScore = jaccard(fromTokens, pathTokens(to));
    const editScore = fromLast && toLast
      ? 1 - levenshtein(fromLast, toLast) / Math.max(fromLast.length, toLast.length) : 0;
    const depthPenalty = Math.abs(from.split('/').length - to.split('/').length) * 0.03;
    const score = Math.round((tokenScore * 0.65 + editScore * 0.35 - depthPenalty) * 100) / 100;
    if (!best || score > best.score) best = { to, score };
  }
  return best && best.score >= floor ? best : null;
}

// Parse any URL list a migration actually has: one-per-line text, CSV
// (url/from column or first column), sitemap.xml (incl. index entries),
// or Mendserp JSON (crawl/audit/ci output, {urls:[…]}, plain array).
export function parseUrlList(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const out = [], seen = new Set();
  const push = (url, extra = {}) => {
    if (!url || typeof url !== 'string') return;
    const key = url.trim();
    if (!key || seen.has(key)) return;
    seen.add(key); out.push({ url: key, ...extra });
  };
  if (/^[[{]/.test(raw)) {
    try {
      const json = JSON.parse(raw);
      return urlsFromJson(json);
    } catch { /* fall through to line parsing */ }
  }
  if (/<(urlset|sitemapindex)[\s>]/i.test(raw)) {
    for (const e of parseSitemap(raw).entries) if (e.loc) push(e.loc);
    return out;
  }
  const rows = parseCsv(raw).filter(r => r.some(c => c.trim()));
  if (!rows.length) return out;
  const header = rows[0].map(c => c.trim().toLowerCase());
  const urlCol = header.findIndex(h => ['url', 'from', 'source', 'old', 'old url', 'address'].includes(h));
  const statusCol = header.findIndex(h => ['status', 'status code', 'code'].includes(h));
  const hitsCol = header.findIndex(h => ['hits', 'count', 'visits', 'requests'].includes(h));
  const start = urlCol > -1 || statusCol > -1 ? 1 : 0;
  for (const r of rows.slice(start)) {
    const url = (r[urlCol > -1 ? urlCol : 0] || '').trim();
    if (!url || /^(url|from|source)$/i.test(url)) continue;
    push(url, {
      ...(statusCol > -1 && r[statusCol] ? { status: Number(r[statusCol]) || null } : {}),
      ...(hitsCol > -1 && r[hitsCol] ? { hits: Number(r[hitsCol]) || null } : {}),
    });
  }
  return out;
}
export function urlsFromJson(json) {
  const out = [], seen = new Set();
  const push = (url, extra = {}) => {
    if (!url || typeof url !== 'string' || seen.has(url)) return;
    seen.add(url); out.push({ url, ...extra });
  };
  if (Array.isArray(json)) {
    for (const item of json)
      if (typeof item === 'string') push(item);
      else if (item && typeof item === 'object') push(item.url || item.path || item.from,
        { status: item.status ?? null, finalUrl: item.finalUrl ?? null, title: item.title ?? null });
    return out;
  }
  if (json && typeof json === 'object') {
    for (const u of json.crawl?.urls || [])
      push(u.url, { status: u.status ?? null, finalUrl: u.finalUrl ?? null, title: u.title ?? null });
    for (const u of json.crawl?.sitemap?.urls || []) push(u);
    for (const p of json.pages || []) push(p.url || p.path, { title: p.title ?? null });
    for (const u of json.urls || []) push(typeof u === 'string' ? u : u.url,
      typeof u === 'object' ? { status: u.status ?? null } : {});
    if (json.target && !out.length) push(json.target);
  }
  return out;
}

// ------------------------------------------------------- #18 migration
// oldUrls/newUrls: [{url,status?,finalUrl?}] (parseUrlList output).
// redirects: [{from,to,status}] supplied map (parseRedirectCsv).
// verify: optional Map/object path -> {status, finalUrl, chain} from
// actually fetching old URLs on the new host (CLI --verify). Without
// it, verdicts are map-based and labelled unverified.
export function analyzeMigration({ oldUrls = [], newUrls = [], redirects = [], verify = null } = {}) {
  const issues = [];
  const newByPath = new Map();
  for (const n of newUrls) {
    const p = normalizePath(n.url);
    if (p && !newByPath.has(p)) newByPath.set(p, n);
  }
  const livePaths = [...newByPath.keys()];
  const mapByFrom = new Map(), dupFrom = [];
  for (const r of redirects) {
    const from = normalizePath(r.from);
    if (!from) continue;
    if (mapByFrom.has(from)) dupFrom.push(from);
    else mapByFrom.set(from, { from, to: r.to, toPath: normalizePath(r.to), status: r.status || 301 });
  }
  for (const from of [...new Set(dupFrom)])
    issues.push(makeIssue('migration-duplicate-redirect', 'medium', from,
      `Redirect map has more than one rule for ${from}`,
      `${from} appears ${redirects.filter(r => normalizePath(r.from) === from).length} times in the map`,
      'Servers apply the first matching rule, so later rules are dead config and the live behaviour may not be the one you reviewed.',
      `Keep exactly one rule for ${from} and delete the rest.`,
      ['Open the redirect map.', `Find every rule with source ${from}.`, 'Keep the intended target, delete the others, redeploy.'],
      'Re-run: mendserp intel migration old.txt new.txt --redirects map.csv'));
  // Chains and loops inside the supplied map.
  for (const rule of mapByFrom.values()) {
    if (rule.toPath && mapByFrom.has(rule.toPath) && rule.toPath !== rule.from)
      issues.push(makeIssue('migration-redirect-chain', 'medium', rule.from,
        `Redirect chain: ${rule.from} -> ${rule.toPath} -> ${mapByFrom.get(rule.toPath).to}`,
        `${rule.from} redirects to ${rule.toPath}, which itself redirects`,
        'Each hop costs crawl budget and latency, and chains break silently when an intermediate rule is removed.',
        `Point ${rule.from} directly at the final target: ${rule.from} -> ${mapByFrom.get(rule.toPath).to} (${rule.status})`,
        ['Update the rule source target to the final URL.', 'Keep the intermediate rule for any other old links.', 'Redeploy and verify.'],
        `curl -I https://your-new-domain${rule.from} shows one ${rule.status} to the final URL`));
    if (rule.toPath === rule.from)
      issues.push(makeIssue('migration-redirect-loop', 'high', rule.from,
        `Redirect loop: ${rule.from} redirects to itself`,
        `${rule.from} -> ${rule.to}`,
        'A self-redirect makes the page unreachable for visitors and crawlers.',
        `Remove the rule for ${rule.from} (the page exists) or point it at the real new URL.`,
        ['Delete or correct the rule.', 'Redeploy.'],
        `curl -I https://your-new-domain${rule.from} returns 200`));
    if (rule.toPath && !newByPath.has(rule.toPath) && !/^https?:\/\//i.test(rule.to) === false && rule.toPath !== rule.from) {
      // External targets are allowed; only flag same-site-looking paths
      // that are absent from the new URL list.
      const external = /^https?:\/\//i.test(rule.to) && newUrls.some(n => {
        try { return new URL(n.url).origin !== new URL(rule.to).origin; } catch { return false; }
      }) && !newUrls.some(n => { try { return new URL(n.url).origin === new URL(rule.to).origin; } catch { return false; } });
      if (!external)
        issues.push(makeIssue('migration-redirect-to-missing', 'high', rule.from,
          `Redirect target does not exist on the new site: ${rule.from} -> ${rule.to}`,
          `${rule.toPath} is not in the new URL list (${livePaths.length} URLs)`,
          'Redirecting to a 404 wastes the old page\'s links and rankings exactly like having no redirect.',
          `Retarget ${rule.from} to the closest live page or restore ${rule.toPath}.` +
            (closestMatch(rule.from, livePaths) ? ` Closest live page: ${closestMatch(rule.from, livePaths).to} (confidence ${closestMatch(rule.from, livePaths).score}).` : ''),
          ['Pick the live page that best replaces the old content.', 'Update the rule.', 'Verify with curl -I.'],
          'Re-run the migration check; the target must be in the new URL list'));
    }
  }

  const kept = [], moved = [], lost = [], suggested = [];
  const verifyOf = p => verify ? (verify instanceof Map ? verify.get(p) : verify[p]) : null;
  for (const old of oldUrls) {
    const p = normalizePath(old.url);
    if (!p) continue;
    const v = verifyOf(p);
    if (newByPath.has(p)) { kept.push({ path: p, url: old.url }); continue; }
    const rule = mapByFrom.get(p);
    if (rule && rule.toPath && newByPath.has(rule.toPath)) {
      moved.push({ path: p, to: rule.to, status: rule.status, source: 'map' });
    } else if (rule && rule.toPath && !newByPath.has(rule.toPath)) {
      lost.push({ path: p, url: old.url, reason: `redirect target ${rule.to} is missing on the new site` });
    } else if (v && v.status >= 200 && v.status < 300) {
      kept.push({ path: p, url: old.url, note: 'verified live (not in new list)' });
    } else if (v && v.finalUrl && normalizePath(v.finalUrl) && newByPath.has(normalizePath(v.finalUrl))) {
      moved.push({ path: p, to: v.finalUrl, status: v.chain?.[0]?.status || 301, source: 'verified-live' });
    } else {
      const match = closestMatch(p, livePaths);
      lost.push({ path: p, url: old.url,
        reason: v ? `verified HTTP ${v.status ?? 'error'} on the new host` : 'not on the new site and no redirect rule',
        suggestion: match });
      if (match) suggested.push({ from: p, to: match.to, status: 301, confidence: match.score,
        reason: 'closest live page (suggestion — review before shipping)' });
    }
    if (v && (v.chain?.length || 0) > 1)
      issues.push(makeIssue('migration-verified-chain', 'medium', p,
        `Live redirect chain for ${p} (${v.chain.length} hops)`,
        v.chain.map(h => `${h.url} (${h.status})`).join(' -> ') + ` -> ${v.finalUrl}`,
        'Multi-hop chains slow visitors and dilute crawl signals; one hop is the migration standard.',
        `Add a direct rule ${p} -> ${v.finalUrl} (301) and remove the intermediate hop.`,
        ['Add the direct rule above the existing rules.', 'Redeploy.', 'Verify one hop.'],
        `curl -I https://your-new-domain${p} shows a single 301`));
    if (v && v.chain?.some(h => h.status === 302 || h.status === 307))
      issues.push(makeIssue('migration-temporary-redirect', 'medium', p,
        `Temporary redirect (302/307) used for a permanent move: ${p}`,
        `Chain statuses: ${v.chain.map(h => h.status).join(', ')}`,
        'Temporary redirects tell search engines to keep the old URL indexed; a migration needs 301/308 so signals move.',
        `Change the rule for ${p} to 301 (or 308).`,
        ['Edit the redirect rule status.', 'Redeploy and verify.'],
        `curl -I https://your-new-domain${p} shows 301 or 308`));
  }
  for (const l of lost)
    issues.push(makeIssue('migration-lost-url', 'high', l.path,
      `Lost URL: ${l.path} has no live page and no working redirect`,
      `${l.url} — ${l.reason}`,
      'Every external link, bookmark and indexed result for this URL now hits a dead end; its ranking signals are lost.',
      l.suggestion
        ? `${l.path}  ${l.suggestion.to}  301   # suggested closest live page, confidence ${l.suggestion.score} — review first`
        : `MANUAL: choose the new page that best replaces ${l.path} (no close match found — Mendserp will not guess), or restore the page. Then add: ${l.path}  /chosen-page  301`,
      ['Review the suggested target (or choose one manually).', 'Add the 301 rule to your redirect map / host config.', 'Redeploy, then verify the old URL lands on a 200 page.'],
      `curl -I https://your-new-domain${l.path} shows 301 to a live page, and the target returns 200`));

  const added = livePaths.filter(p => !oldUrls.some(o => normalizePath(o.url) === p) &&
    ![...mapByFrom.values()].some(r => r.toPath === p));
  const covered = kept.length + moved.length;
  const health = pct(covered, Math.max(oldUrls.length, 1));
  const redirectMap = [
    ...moved.filter(m => m.source === 'map').map(m => ({ from: m.path, to: m.to, status: m.status, confidence: 1, reason: 'supplied map, target live' })),
    ...suggested,
  ];
  return {
    kind: 'migration', title: 'Site migration — old vs new URLs (#18)',
    health,
    summary: {
      'old URLs': oldUrls.length, 'new URLs': newUrls.length,
      'kept (same path)': kept.length, 'moved (redirect to live)': moved.length,
      'lost': lost.length, 'new pages added': added.length,
      'redirect rules supplied': mapByFrom.size,
      'suggested redirects': suggested.length,
      'coveragePct': health,
      'verified live': verify ? 'yes (--verify fetched old URLs)' : 'no — map/list based; add --verify --base https://new-domain to fetch',
    },
    tables: [
      { title: 'Lost URLs (fix these first)', headers: ['Old path', 'Reason', 'Suggested target', 'Confidence'],
        rows: lost.map(l => [l.path, l.reason, l.suggestion?.to || 'MANUAL — choose', l.suggestion?.score ?? '—']) },
      { title: 'Redirect map (supplied + suggested)', headers: ['From', 'To', 'Status', 'Confidence', 'Reason'],
        rows: redirectMap.map(r => [r.from, r.to, r.status, r.confidence, r.reason]) },
      { title: 'Kept / moved', headers: ['Old path', 'Outcome', 'Target'],
        rows: [...kept.map(k => [k.path, 'kept', k.path]),
               ...moved.map(m => [m.path, `redirect (${m.source})`, m.to])] },
    ],
    issues: sortIssues(issues),
    kept, moved, lost, added, redirectMap,
  };
}

// Fetch old URLs against the new host to verify redirects for real.
// SSRF-guarded safeFetch, capped, rate-limited by the caller options.
export async function verifyRedirects(oldUrls, base, { fetchImpl = globalThis.fetch,
  allowPrivate = false, cap = 200, delayMs = 100 } = {}) {
  const origin = new URL(base).origin;
  const out = {};
  let last = 0;
  for (const old of oldUrls.slice(0, cap)) {
    const p = normalizePath(old.url);
    if (!p || out[p]) continue;
    const wait = Math.max(0, last + delayMs - Date.now());
    if (wait) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    const res = await safeFetch(origin + p, { fetchImpl, allowPrivate, maxBytes: 65536 });
    out[p] = { status: res.status, finalUrl: res.finalUrl,
      chain: res.redirectChain || [], error: res.error || null };
  }
  return out;
}

// -------------------------------------------------- #21 404 monitor
// broken: [{url,status?,hits?,referrer?}] from logs/crawl/CSV.
// liveUrls: [{url}] or [string]. Existing redirects are honoured.
export function analyze404Monitor({ broken = [], liveUrls = [], redirects = [] } = {}) {
  const issues = [];
  const livePaths = [...new Set(liveUrls.map(u => normalizePath(typeof u === 'string' ? u : u.url)).filter(Boolean))];
  const liveSet = new Set(livePaths);
  const mapByFrom = new Map(redirects.map(r => [normalizePath(r.from), r]));
  const rows = [], redirectMap = [];
  const sorted = [...broken].sort((a, b) => (b.hits || 0) - (a.hits || 0));
  let covered = 0;
  for (const b of sorted) {
    const p = normalizePath(b.url);
    if (!p) continue;
    if (liveSet.has(p)) {
      rows.push({ path: p, status: b.status ?? null, hits: b.hits ?? null,
        verdict: 'stale — page is live now', suggestion: null, confidence: null });
      covered++;
      continue;
    }
    const rule = mapByFrom.get(p);
    if (rule && liveSet.has(normalizePath(rule.to))) {
      rows.push({ path: p, status: b.status ?? null, hits: b.hits ?? null,
        verdict: `already redirects to ${rule.to}`, suggestion: rule.to, confidence: 1 });
      covered++;
      continue;
    }
    const match = closestMatch(p, livePaths);
    rows.push({ path: p, status: b.status ?? 404, hits: b.hits ?? null,
      referrer: b.referrer || null,
      verdict: match ? 'suggested redirect' : 'MANUAL — no close live page',
      suggestion: match?.to || null, confidence: match?.score ?? null });
    if (match) redirectMap.push({ from: p, to: match.to, status: 301,
      confidence: match.score, reason: `closest live page for ${b.hits ? b.hits + ' hit(s)' : 'broken URL'} — review before shipping` });
    issues.push(makeIssue('broken-url-404', (b.hits || 0) >= 50 ? 'high' : 'medium', p,
      `Broken URL ${p}${b.hits ? ` (${b.hits} hit(s))` : ''} returns ${b.status ?? 404}`,
      `${b.url}${b.referrer ? ` — top referrer: ${b.referrer}` : ''}${b.hits ? ` — ${b.hits} request(s) in the sample` : ''}`,
      'Visitors and crawlers following old links hit a dead end; repeated 404s waste crawl budget and lose the link equity pointing here.',
      match ? `${p}  ${match.to}  301   # closest live page, confidence ${match.score} — review first`
        : `MANUAL: restore ${p}, or redirect it to the most relevant live page (no close match — Mendserp will not guess). If it is truly gone with no replacement, serve a helpful custom 404 with search + popular links.`,
      ['Review the suggested target.', 'Add the 301 rule (or restore the page).', 'Update any internal links pointing at the broken URL.', 'Verify the old URL lands on a 200 page.'],
      `curl -I https://your-domain${p} shows 301 to a live page (or 200 if restored)`));
  }
  const totalHits = sorted.reduce((s, b) => s + (b.hits || 0), 0);
  return {
    kind: 'not-found', title: '404 / redirect monitor (#21)',
    health: pct(covered, Math.max(rows.length, 1)),
    summary: {
      'broken URLs': rows.length, 'total hits in sample': totalHits || 'not supplied',
      'already covered': covered, 'suggested redirects': redirectMap.length,
      'manual decisions': rows.filter(r => r.verdict.startsWith('MANUAL')).length,
      'coveragePct': pct(covered, Math.max(rows.length, 1)),
    },
    tables: [{ title: 'Broken URLs by hits', headers: ['Path', 'Status', 'Hits', 'Verdict', 'Suggested target', 'Confidence'],
      rows: rows.map(r => [r.path, r.status ?? '—', r.hits ?? '—', r.verdict, r.suggestion || '—', r.confidence ?? '—']) }],
    issues: sortIssues(issues),
    rows, redirectMap,
  };
}

// ------------------------------------------- #19 accessibility depth
// Static-HTML accessibility checks. Honest limits: this reads served
// HTML only — it is not a WCAG audit, cannot see rendered layout,
// focus order in JS widgets, or contrast from external CSS. It catches
// the deterministic failures (missing alt/labels/names, heading skips,
// positive tabindex, duplicate ids, zoom blocking, inline contrast).
const attrOf = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null;
};
const strip = s => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const NAMED_COLORS = { black: [0,0,0], white: [255,255,255], red: [255,0,0], green: [0,128,0],
  blue: [0,0,255], gray: [128,128,128], grey: [128,128,128], silver: [192,192,192],
  maroon: [128,0,0], purple: [128,0,128], navy: [0,0,128], teal: [0,128,128], yellow: [255,255,0] };
export function parseColor(value) {
  const v = String(value || '').trim().toLowerCase();
  if (NAMED_COLORS[v]) return NAMED_COLORS[v];
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  const rgb = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  return rgb ? [+rgb[1], +rgb[2], +rgb[3]] : null;
}
export function contrastRatio(fg, bg) {
  const lum = rgb => rgb.map(c => { const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); })
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100;
}

export function analyzeAccessibility(pages) {
  const issues = [];
  let elements = 0;
  for (const pg of pages) {
    const html = pg.html || '';
    const url = pg.url;
    const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
    if (!pg.lang)
      issues.push(makeIssue('a11y-lang', 'high', url,
        'Page has no lang attribute on <html>',
        `<html> tag carries no lang (title: "${pg.title || 'untitled'}")`,
        'Screen readers pick pronunciation from lang; without it, content is read in the wrong language rules.',
        '<html lang="en">  <!-- use your real language code: bn, es, hi… -->',
        ['Open the page template.', 'Add lang to the <html> tag.', 'Redeploy.'],
        'Re-run: mendserp intel a11y <dir> — a11y-lang must disappear'));
    const viewport = (html.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i) || [])[0];
    const vpContent = viewport ? attrOf(viewport, 'content') || '' : '';
    if (/user-scalable\s*=\s*(no|0)/i.test(vpContent) ||
        (vpContent.match(/maximum-scale\s*=\s*([\d.]+)/i) && +vpContent.match(/maximum-scale\s*=\s*([\d.]+)/i)[1] < 2))
      issues.push(makeIssue('a11y-zoom-blocked', 'high', url,
        'Viewport blocks pinch zoom',
        `viewport content: "${vpContent}"`,
        'Low-vision visitors need zoom; blocking it is a WCAG failure and a real usability wall.',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        ['Replace the viewport meta with the line above.', 'Redeploy.'],
        'Re-run intel a11y; also pinch-zoom the live page on a phone'));
    // Images: alt attribute absent (alt="" = decorative, allowed).
    for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
      elements++;
      if (attrOf(m[0], 'alt') == null && !/role\s*=\s*["'](presentation|none)["']/i.test(m[0]))
        issues.push(makeIssue('a11y-img-alt', 'high', url,
          'Image has no alt attribute',
          m[0].slice(0, 160),
          'Screen readers announce the file name or nothing; search engines lose the image context too.',
          'MANUAL: describe the image in alt="…" (what a visitor who cannot see it needs), or alt="" if purely decorative. Mendserp never invents alt text.',
          ['Decide: informative or decorative?', 'Add alt text (or alt="" for decorative).', 'Redeploy.'],
          'Re-run intel a11y — a11y-img-alt must disappear'));
    }
    // Form controls need a programmatic label.
    const labelFors = new Set([...body.matchAll(/<label\b[^>]*>/gi)]
      .map(m => attrOf(m[0], 'for')).filter(Boolean));
    for (const m of body.matchAll(/<(input|select|textarea)\b[^>]*>/gi)) {
      const tag = m[0], type = (attrOf(tag, 'type') || 'text').toLowerCase();
      if (m[1].toLowerCase() === 'input' && ['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
      elements++;
      const id = attrOf(tag, 'id');
      const labelled = (id && labelFors.has(id)) || attrOf(tag, 'aria-label') ||
        attrOf(tag, 'aria-labelledby') || attrOf(tag, 'title');
      if (!labelled)
        issues.push(makeIssue('a11y-form-label', 'high', url,
          `Form ${m[1].toLowerCase()} has no label`,
          tag.slice(0, 160) + (attrOf(tag, 'placeholder') ? ' (placeholder is not a label — it vanishes while typing)' : ''),
          'Without a label, screen-reader and voice-control users cannot tell what the field wants.',
          id ? `<label for="${id}">MANUAL: field name</label>` : '<label>MANUAL: field name <input …></label>  <!-- or add id + <label for> -->',
          ['Add a visible <label> linked with for/id (best) or aria-label.', 'Keep the placeholder as a hint only.', 'Redeploy.'],
          'Click the label text — the field must focus; re-run intel a11y'));
    }
    // Links/buttons need an accessible name; generic text is weak.
    for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = attrOf('<a' + m[1] + '>', 'href');
      if (!href) continue;
      elements++;
      const name = strip(m[2]) || attrOf('<a' + m[1] + '>', 'aria-label') ||
        attrOf('<a' + m[1] + '>', 'title') ||
        ((m[2].match(/<img\b[^>]*>/i) || [])[0] ? attrOf(m[2].match(/<img\b[^>]*>/i)[0], 'alt') : null);
      if (!name)
        issues.push(makeIssue('a11y-link-name', 'high', url,
          'Link has no accessible name (empty text, no aria-label)',
          `<a href="${href}">…</a>`,
          'Screen readers announce just "link"; keyboard users tabbing through hear nothing useful.',
          `<a href="${href}" aria-label="MANUAL: where this link goes">…</a>`,
          ['Add visible text or an aria-label describing the destination.', 'Redeploy.'],
          'Tab through the page with a screen reader or re-run intel a11y'));
      else if (anchorQuality(name).label === 'generic')
        issues.push(makeIssue('a11y-link-generic', 'low', url,
          `Generic link text "${name}"`,
          `<a href="${href}">${name}</a>`,
          'Link lists read out of context ("click here, click here…") tell assistive-tech users nothing.',
          `MANUAL: rewrite as descriptive text, e.g. "See pricing plans" instead of "${name}".`,
          ['Rewrite the link text to name its destination.', 'Redeploy.'],
          'Re-run intel a11y'));
    }
    for (const m of body.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
      elements++;
      const name = strip(m[2]) || attrOf('<button' + m[1] + '>', 'aria-label') ||
        attrOf('<button' + m[1] + '>', 'title');
      if (!name)
        issues.push(makeIssue('a11y-button-name', 'high', url,
          'Button has no accessible name (icon-only without aria-label)',
          `<button${m[1].slice(0, 80)}>…</button>`,
          'Icon-only buttons are announced as just "button" — unusable with a screen reader.',
          '<button aria-label="MANUAL: what this button does">…</button>',
          ['Add an aria-label naming the action.', 'Redeploy.'],
          'Re-run intel a11y'));
    }
    // Headings: skips and empties.
    const headings = [...body.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
      .map(m => ({ level: +m[1], text: strip(m[2]) }));
    for (let i = 1; i < headings.length; i++)
      if (headings[i].level > headings[i - 1].level + 1)
        issues.push(makeIssue('a11y-heading-skip', 'medium', url,
          `Heading level skips h${headings[i - 1].level} -> h${headings[i].level}`,
          `"${headings[i - 1].text}" (h${headings[i - 1].level}) then "${headings[i].text}" (h${headings[i].level})`,
          'Screen-reader users navigate by heading outline; skipped levels make the structure look broken.',
          `Change the h${headings[i].level} "${headings[i].text}" to h${headings[i - 1].level + 1} (style it with CSS if size was the reason).`,
          ['Renumber headings in order h1 -> h2 -> h3.', 'Use CSS for visual size.', 'Redeploy.'],
          'Re-run intel a11y'));
    for (const h of headings)
      if (!h.text)
        issues.push(makeIssue('a11y-heading-empty', 'medium', url,
          `Empty h${h.level} heading`, `<h${h.level}></h${h.level}> (or icon-only)`,
          'Empty headings pollute the outline screen readers announce.',
          'Remove the empty heading, or put real heading text in it.',
          ['Delete or fill the heading.', 'Redeploy.'], 'Re-run intel a11y'));
    // Positive tabindex breaks natural focus order.
    for (const m of body.matchAll(/\btabindex\s*=\s*["']?(\d+)/gi))
      if (+m[1] > 0)
        issues.push(makeIssue('a11y-tabindex', 'medium', url,
          `Positive tabindex="${m[1]}" hijacks keyboard order`,
          `tabindex="${m[1]}" found in page HTML`,
          'Positive tabindex jumps ahead of everything else, making keyboard navigation unpredictable.',
          'Use tabindex="0" (natural order) or remove the attribute; fix order in the DOM instead.',
          ['Replace positive tabindex values with 0 or remove them.', 'Redeploy.'],
          'Tab through the page top to bottom; order must follow the visual layout'));
    // Duplicate ids break labels/aria references.
    const ids = [...body.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
    const dupIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    for (const id of dupIds)
      issues.push(makeIssue('a11y-duplicate-id', 'medium', url,
        `Duplicate id "${id}" (${ids.filter(x => x === id).length} times)`,
        `id="${id}" appears ${ids.filter(x => x === id).length} times`,
        'Labels and aria-labelledby point at the first match only, so later controls get the wrong name.',
        `Give each element a unique id (e.g. ${id}-2) and update its label/aria references.`,
        ['Rename duplicate ids.', 'Update for/aria-labelledby references.', 'Redeploy.'],
        'Re-run intel a11y'));
    // aria-hidden containing focusable elements.
    for (const m of body.matchAll(/<(\w+)\b[^>]*aria-hidden\s*=\s*["']true["'][^>]*>([\s\S]*?)<\/\1>/gi))
      if (/<(a|button|input|select|textarea)\b/i.test(m[2]))
        issues.push(makeIssue('a11y-aria-hidden-focusable', 'high', url,
          'aria-hidden="true" wraps focusable elements',
          `<${m[1]} aria-hidden="true"> contains a link/button/input`,
          'Keyboard users can tab to controls that screen readers are told do not exist — a classic trap.',
          'Remove aria-hidden, or also remove the focusable elements from tab order (tabindex="-1" + inert where supported).',
          ['Decide: visible+announced, or fully hidden.', 'Apply the fix and redeploy.'],
          'Tab through the page; nothing focusable may be aria-hidden'));
    // Inline-style contrast (only when both colours are inline).
    for (const m of body.matchAll(/<(\w+)\b[^>]*style\s*=\s*["']([^"']*)["'][^>]*>([^<]{3,})/gi)) {
      const style = m[2];
      const fg = parseColor((style.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i) || [])[1]);
      const bg = parseColor((style.match(/background(?:-color)?\s*:\s*([^;]+)/i) || [])[1]);
      if (!fg || !bg) continue;
      const ratio = contrastRatio(fg, bg);
      if (ratio < 4.5)
        issues.push(makeIssue('a11y-contrast-inline', ratio < 3 ? 'high' : 'medium', url,
          `Inline text contrast ${ratio}:1 is below WCAG AA 4.5:1`,
          `<${m[1]} style="${style.slice(0, 100)}">"${strip(m[3]).slice(0, 60)}"`,
          'Low-contrast text is unreadable for low-vision visitors and in bright sunlight on phones.',
          'MANUAL: darken the text or lighten the background until the ratio is at least 4.5:1 (3:1 for large text ≥24px).',
          ['Adjust the inline colours.', 'Check with any contrast checker.', 'Redeploy.'],
          'Re-run intel a11y — inline contrast is re-measured'));
    }
    // Skip link: only when the page has a nav to skip.
    if (/<nav\b/i.test(body) && !/href\s*=\s*["']#(main|content|skip)/i.test(body))
      issues.push(makeIssue('a11y-skip-link', 'low', url,
        'No skip-to-content link before the navigation',
        'Page has <nav> but no <a href="#main">-style skip link',
        'Keyboard users must tab through every nav link on every page.',
        '<a class="skip-link" href="#main">Skip to main content</a>  <!-- first element in <body>; give <main id="main"> -->',
        ['Add the skip link as the first body element.', 'Style it visible on focus.', 'Redeploy.'],
        'Press Tab on the live page — the skip link appears first'));
  }
  const byCheck = {};
  for (const i of issues) byCheck[i.id] = (byCheck[i.id] || 0) + 1;
  return {
    kind: 'a11y', title: 'Accessibility depth — static HTML (#19)',
    health: depthHealth(issues),
    summary: {
      pages: pages.length, 'interactive/image elements checked': elements,
      issues: issues.length, ...Object.fromEntries(Object.entries(byCheck).map(([k, v]) => [k, v])),
      'healthPct': depthHealth(issues),
      scope: 'served HTML only — not a WCAG certification; rendered layout, JS widgets and external-CSS contrast need manual/AT testing',
    },
    tables: [{ title: 'Issues by check', headers: ['Check', 'Count'],
      rows: Object.entries(byCheck).sort((a, b) => b[1] - a[1]) }],
    issues: sortIssues(issues),
  };
}

// ------------------------------------------ #19 security headers
export const SECURITY_HEADERS = [
  { name: 'strict-transport-security', label: 'HSTS', severity: 'high',
    snippet: 'Strict-Transport-Security: max-age=31536000; includeSubDomains',
    why: 'HSTS forces HTTPS on return visits, blocking downgrade/man-in-the-middle attacks on first-byte redirects.' },
  { name: 'content-security-policy', label: 'Content-Security-Policy', severity: 'high',
    snippet: "Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'self'; base-uri 'self'",
    why: 'CSP is the main defence-in-depth against XSS: even if markup is injected, unapproved scripts cannot run. Start in report-only mode if unsure.' },
  { name: 'x-content-type-options', label: 'X-Content-Type-Options', severity: 'medium',
    snippet: 'X-Content-Type-Options: nosniff',
    why: 'Stops browsers MIME-sniffing uploads into executable content.' },
  { name: 'referrer-policy', label: 'Referrer-Policy', severity: 'medium',
    snippet: 'Referrer-Policy: strict-origin-when-cross-origin',
    why: 'Prevents full URLs (with tokens/ids) leaking to third-party sites via the Referer header.' },
  { name: 'permissions-policy', label: 'Permissions-Policy', severity: 'low',
    snippet: 'Permissions-Policy: camera=(), microphone=(), geolocation=()',
    why: 'Declares which powerful browser features the page may use; embedded third parties inherit the restriction.' },
  { name: 'cross-origin-opener-policy', label: 'Cross-Origin-Opener-Policy', severity: 'low',
    snippet: 'Cross-Origin-Opener-Policy: same-origin',
    why: 'Isolates the browsing context from cross-origin openers (Spectre-class and tab-nabbing defence).' },
];
export function parseHeadersText(text) {
  const raw = String(text || '').trim();
  const headers = {};
  if (/^\{/.test(raw)) {
    try {
      const json = JSON.parse(raw);
      const src = json.headers && typeof json.headers === 'object' ? json.headers : json;
      for (const [k, v] of Object.entries(src)) headers[k.toLowerCase()] = String(v);
      return { headers, status: json.status ?? null, url: json.url ?? null };
    } catch { /* fall through */ }
  }
  let status = null;
  for (const line of raw.split(/\r?\n/)) {
    const s = line.match(/^HTTP\/[\d.]+\s+(\d{3})/i);
    if (s) { status = +s[1]; continue; }
    const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (m) headers[m[1].toLowerCase()] = m[2].trim();
  }
  return { headers, status, url: null };
}
export function analyzeSecurityHeaders({ url = '(headers supplied)', headers = {}, status = null } = {}) {
  const h = {};
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = String(v);
  const issues = [];
  const isHttps = /^https:/i.test(url);
  if (/^http:/i.test(url))
    issues.push(makeIssue('security-https', 'critical', url,
      'Site is served over plain HTTP', url,
      'Everything — logins, forms, content — travels unencrypted and can be altered in transit; browsers mark it Not Secure and rankings suffer.',
      'Enable HTTPS (free via Let\'s Encrypt / your host), redirect http -> https with 301, then add HSTS.',
      ['Turn on the TLS certificate at your host.', 'Force the https redirect.', 'Update internal links/sitemap to https.', 'Add HSTS after https works everywhere.'],
      'curl -I http://your-domain shows 301 to https; the https page loads with a valid padlock'));
  const rows = [];
  for (const def of SECURITY_HEADERS) {
    const value = h[def.name] || null;
    let verdict = value ? 'present' : 'missing';
    if (def.name === 'strict-transport-security' && value) {
      const maxAge = +(value.match(/max-age\s*=\s*(\d+)/i) || [])[1] || 0;
      if (!isHttps && /^https?:/i.test(url)) verdict = 'ignored on http';
      else if (maxAge < 15552000) verdict = `weak (max-age ${maxAge} < 15552000)`;
      else if (!/includesubdomains/i.test(value)) verdict = 'present (add includeSubDomains)';
      else verdict = 'strong';
      if (verdict.startsWith('weak') || verdict.startsWith('ignored'))
        issues.push(makeIssue('security-hsts-weak', 'medium', url,
          `HSTS is ${verdict}`, `${def.label}: ${value}`,
          def.why, def.snippet,
          ['Raise max-age to 31536000 and add includeSubDomains (only when every subdomain is https-ready).', 'Redeploy.'],
          `curl -I ${url} | grep -i strict-transport`));
    }
    if (def.name === 'content-security-policy' && value) {
      const weak = [];
      if (/script-src[^;]*'unsafe-inline'/i.test(value) || /default-src[^;]*'unsafe-inline'/i.test(value)) weak.push("'unsafe-inline' scripts");
      if (/'unsafe-eval'/i.test(value)) weak.push("'unsafe-eval'");
      if (/default-src\s+\*/i.test(value)) weak.push('default-src *');
      if (weak.length) {
        verdict = `present but weak (${weak.join(', ')})`;
        issues.push(makeIssue('security-csp-weak', 'medium', url,
          `CSP allows ${weak.join(' and ')}`, `${def.label}: ${value.slice(0, 200)}`,
          'unsafe-inline/unsafe-eval largely cancel CSP\'s XSS protection; move inline scripts to files or use nonces/hashes.',
          "script-src 'self'  <!-- plus specific trusted hosts; use nonces for unavoidable inline scripts -->",
          ['Inventory inline scripts.', 'Move them to files or add nonces.', 'Test in Content-Security-Policy-Report-Only first, then enforce.'],
          'Browser console shows no CSP violations on key pages'));
      } else verdict = 'present';
    }
    if (def.name === 'x-content-type-options' && value && !/nosniff/i.test(value))
      verdict = `wrong value "${value}" (must be nosniff)`;
    if (def.name === 'referrer-policy' && value &&
        !/^(no-referrer|same-origin|strict-origin|strict-origin-when-cross-origin|origin|origin-when-cross-origin)$/i.test(value.trim()))
      verdict = `unusual value "${value}"`;
    rows.push([def.label, verdict, value ? value.slice(0, 90) : '—']);
    if (!value && !(def.name === 'strict-transport-security' && !isHttps && /^http:/i.test(url)))
      issues.push(makeIssue(`security-${def.name}`, def.severity, url,
        `Missing ${def.label} header`, `${url} response has no ${def.name} header`,
        def.why, def.snippet,
        ['Add the header at your host/CDN/framework (Netlify _headers, Vercel vercel.json, Nginx add_header, Apache Header set).',
         'Redeploy.', 'Verify on the live URL — headers in config files do nothing until served.'],
        `curl -I ${url} | grep -i ${def.name}`));
  }
  // Clickjacking: X-Frame-Options or CSP frame-ancestors.
  const xfo = h['x-frame-options'];
  const frameAncestors = /frame-ancestors/i.test(h['content-security-policy'] || '');
  rows.push(['Clickjacking (X-Frame-Options / frame-ancestors)',
    xfo || frameAncestors ? 'protected' : 'missing', xfo || (frameAncestors ? 'CSP frame-ancestors' : '—')]);
  if (!xfo && !frameAncestors)
    issues.push(makeIssue('security-clickjacking', 'medium', url,
      'No clickjacking protection (X-Frame-Options / CSP frame-ancestors)',
      `${url} can be framed by any site`,
      'Attackers can overlay your pages invisibly and trick users into clicking real buttons (likejacking / UI redress).',
      "X-Frame-Options: SAMEORIGIN   <!-- or CSP: frame-ancestors 'self' -->",
      ['Add the header (SAMEORIGIN unless you intentionally embed).', 'Redeploy.'],
      `curl -I ${url} | grep -i x-frame`));
  for (const leak of ['server', 'x-powered-by', 'x-aspnet-version'])
    if (h[leak]) {
      rows.push([`Disclosure: ${leak}`, 'present (consider removing)', h[leak].slice(0, 60)]);
      issues.push(makeIssue('security-version-disclosure', 'low', url,
        `${leak} header discloses stack details`, `${leak}: ${h[leak]}`,
        'Version banners help attackers pick known exploits for your exact stack.',
        `Remove or genericise the ${leak} header at the server/CDN.`,
        ['Disable the banner in server config.', 'Redeploy.'],
        `curl -I ${url} | grep -i ${leak} returns nothing`));
    }
  if (h['set-cookie']) {
    const cookie = h['set-cookie'];
    const missing = ['secure', 'httponly', 'samesite'].filter(f => !new RegExp(`;\\s*${f}`, 'i').test(cookie));
    rows.push(['Cookie flags', missing.length ? `missing ${missing.join(', ')}` : 'Secure+HttpOnly+SameSite', cookie.slice(0, 60) + '…']);
    if (missing.length)
      issues.push(makeIssue('security-cookie-flags', 'medium', url,
        `Set-Cookie missing ${missing.join(', ')}`, cookie.slice(0, 160),
        'Secure stops cookie leakage over http, HttpOnly blocks XSS cookie theft, SameSite blunts CSRF.',
        'Set-Cookie: name=value; Secure; HttpOnly; SameSite=Lax; Path=/',
        ['Add the missing flags where the cookie is set.', 'Redeploy and re-login to test.'],
        `curl -I ${url} | grep -i set-cookie shows all three flags`));
  }
  return {
    kind: 'security', title: 'Security headers depth (#19)',
    health: depthHealth(issues),
    summary: { url, status: status ?? 'not supplied', issues: issues.length,
      'healthPct': depthHealth(issues),
      scope: 'response headers only — not a penetration test; application vulnerabilities need dedicated testing' },
    tables: [{ title: 'Header verdicts', headers: ['Header', 'Verdict', 'Value'], rows }],
    issues: sortIssues(issues),
    headers: h,
  };
}
// Local folder: headers live in host config, not HTML. Report what the
// config declares; absence means "test the live URL", not "insecure".
export function analyzeSecurityConfigFiles(files = {}) {
  const names = Object.keys(files);
  const joined = names.map(n => files[n]).join('\n');
  const found = {};
  for (const def of [...SECURITY_HEADERS.map(d => d.name), 'x-frame-options']) {
    const re = new RegExp(def.replace(/-/g, '[-_]'), 'i');
    if (re.test(joined)) found[def] = '(declared in config — verify live)';
  }
  const result = analyzeSecurityHeaders({ url: '(local config files)', headers: found });
  result.kind = 'security';
  result.summary['config files inspected'] = names.length ? names.join(', ') : 'none found (_headers, vercel.json, .htaccess, nginx.conf…)';
  if (!names.length) {
    // No config to inspect: one honest issue, not seven "missing"
    // verdicts we cannot actually prove from a folder.
    result.issues = [];
    result.tables[0].rows = result.tables[0].rows.map(([label]) =>
      [label, 'unknown — test the live URL', '—']);
    result.issues.unshift(makeIssue('security-no-config', 'medium', '(local folder)',
      'No header config found in this folder',
      'No _headers / vercel.json / .htaccess / nginx config to inspect',
      'Security headers are set by the host, not by HTML — a folder audit cannot prove they are served.',
      'Test the live site: mendserp intel security https://your-domain',
      ['Deploy.', 'Run intel security on the live URL.', 'Add missing headers at the host.'],
      'curl -I https://your-domain shows the headers'));
  }
  result.health = depthHealth(result.issues);
  result.summary.healthPct = result.health;
  result.summary.issues = result.issues.length;
  return result;
}
export async function fetchSecurityHeaders(url, { fetchImpl = globalThis.fetch, allowPrivate = false } = {}) {
  const res = await safeFetch(url, { fetchImpl, allowPrivate, maxBytes: 65536 });
  if (res.blocked) throw new Error(res.error);
  return analyzeSecurityHeaders({ url: res.finalUrl || url, headers: res.headers || {}, status: res.status });
}

// ------------------------------- #20 local / e-commerce depth
const LOCAL_TYPES = ['LocalBusiness','Restaurant','Store','Dentist','Plumber','Electrician',
  'HairSalon','AutoRepair','MedicalBusiness','ProfessionalService','HomeAndConstructionBusiness',
  'FoodEstablishment','HealthAndBeautyBusiness','LegalService','RealEstateAgent','TravelAgency',
  'Hotel','LodgingBusiness','EntertainmentBusiness','SportsActivityLocation','ShoppingCenter'];
const schemaNodes = pg => {
  const out = [];
  const visit = x => { if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(visit);
    if (x['@type']) out.push(x);
    for (const v of Object.values(x)) if (v && typeof v === 'object') visit(v); };
  for (const node of pg.jsonLd || []) visit(node);
  return out;
};
const typesOf = node => [].concat(node['@type'] || []);
const digits = s => String(s || '').replace(/\D/g, '').replace(/^00/, '');
const PHONE_RE = /(?:\+?\d[\d\s().-]{6,}\d)/g;
function phonesInText(text) {
  const found = new Set();
  for (const m of String(text || '').matchAll(PHONE_RE)) {
    const d = digits(m[0]);
    if (d.length >= 7 && d.length <= 15) found.add(d);
  }
  return [...found];
}
const FACET_PARAMS = ['sort','order','filter','color','colour','size','brand','price','min_price',
  'max_price','rating','availability','material','style','view','per_page','limit','q','search','s'];
const PAGE_PARAMS = ['page','p','paged','pg','offset'];

export function analyzeLocalEcommerce(pages, { mode = 'auto' } = {}) {
  const issues = [];
  const allNodes = pages.flatMap(pg => schemaNodes(pg).map(n => ({ node: n, page: pg.url })));
  const localNodes = allNodes.filter(({ node }) => typesOf(node).some(t => LOCAL_TYPES.includes(t)));
  const productNodes = allNodes.filter(({ node }) => typesOf(node).includes('Product'));
  const looksLocal = localNodes.length > 0 || pages.some(pg => /contact|about|location/i.test(pg.url) && phonesInText(pg.text).length);
  const looksEcom = productNodes.length > 0 || pages.some(pg => /add to cart|buy now|checkout/i.test(pg.text || ''));
  const doLocal = mode === 'local' || (mode === 'auto' && looksLocal);
  const doEcom = mode === 'ecommerce' || (mode === 'auto' && looksEcom);
  const tables = [];

  if (doLocal) {
    const schemaPhones = new Set(), schemaNames = new Set(), schemaAddresses = new Set();
    for (const { node, page } of localNodes) {
      if (node.name) schemaNames.add(String(node.name).trim());
      if (node.telephone) schemaPhones.add(digits(node.telephone));
      const addr = node.address;
      if (addr && typeof addr === 'object')
        schemaAddresses.add([addr.streetAddress, addr.addressLocality, addr.postalCode]
          .filter(Boolean).join(', ').toLowerCase());
      else if (typeof addr === 'string') schemaAddresses.add(addr.toLowerCase());
      const missing = [];
      if (!node.name) missing.push('name');
      if (!node.address) missing.push('address');
      if (!node.telephone) missing.push('telephone');
      if (!node.openingHours && !node.openingHoursSpecification) missing.push('openingHours');
      if (!node.geo) missing.push('geo');
      if (!node.url) missing.push('url');
      if (!node.sameAs) missing.push('sameAs (Google Business Profile / social profiles)');
      if (missing.length)
        issues.push(makeIssue('local-schema-incomplete', missing.includes('address') || missing.includes('telephone') ? 'high' : 'medium', page,
          `${typesOf(node)[0]} schema is missing: ${missing.join(', ')}`,
          `Schema on ${page} declares ${Object.keys(node).filter(k => !k.startsWith('@')).join(', ') || 'almost nothing'}`,
          'Local packs and map results read name/address/phone/hours from structured data; gaps mean competitors with complete data win the slot.',
          'MANUAL: add the true values only — Mendserp will not invent your address, phone or hours:\n' +
            JSON.stringify({ '@context': 'https://schema.org', '@type': typesOf(node)[0],
              name: node.name || 'MANUAL: business name',
              telephone: node.telephone || 'MANUAL: +880…',
              address: node.address || { '@type': 'PostalAddress', streetAddress: 'MANUAL', addressLocality: 'MANUAL', postalCode: 'MANUAL', addressCountry: 'MANUAL' },
              openingHours: node.openingHours || 'MANUAL: Mo-Sa 09:00-21:00',
              geo: node.geo || { '@type': 'GeoCoordinates', latitude: 'MANUAL', longitude: 'MANUAL' } }, null, 2),
          ['Fill every MANUAL field with the real business facts.', 'Keep them identical to your Google Business Profile.', 'Redeploy and validate.'],
          'Rich Results Test shows the LocalBusiness entity with no missing recommended fields'));
    }
    if (!localNodes.length) {
      const withPhone = pages.filter(pg => phonesInText(pg.text).length);
      issues.push(makeIssue('local-schema-missing', 'high', pages[0]?.url || '/',
        'No LocalBusiness schema found on any page',
        `${pages.length} page(s) checked; phone-like numbers visible on ${withPhone.length} page(s) but no LocalBusiness JSON-LD`,
        'Without structured NAP (name/address/phone), local search must guess your business facts from text — and often guesses wrong or picks a competitor.',
        'MANUAL skeleton — fill with your true facts, paste in <head> of the home/contact page:\n' +
          JSON.stringify({ '@context': 'https://schema.org', '@type': 'LocalBusiness',
            name: 'MANUAL: business name', telephone: 'MANUAL: +880…',
            address: { '@type': 'PostalAddress', streetAddress: 'MANUAL', addressLocality: 'MANUAL', addressCountry: 'MANUAL' },
            openingHours: 'MANUAL: Mo-Sa 09:00-21:00' }, null, 2),
        ['Fill the MANUAL fields.', 'Paste into the home and contact pages.', 'Validate and redeploy.'],
        'Re-run: mendserp intel local <dir>'));
    }
    // NAP consistency: visible phones vs schema phones, across pages.
    const visiblePhones = new Map();
    for (const pg of pages) {
      const telLinks = (pg.anchors || []).filter(a => /^tel:/i.test(a.href || ''))
        .map(a => digits(a.href.replace(/^tel:/i, '')));
      for (const p of [...phonesInText(pg.text), ...telLinks])
        if (!visiblePhones.has(p)) visiblePhones.set(p, []);
      for (const p of new Set([...phonesInText(pg.text), ...telLinks]))
        visiblePhones.get(p).push(pg.url);
    }
    const distinctVisible = [...visiblePhones.keys()];
    if (distinctVisible.length > 1)
      issues.push(makeIssue('local-nap-phone-variants', 'medium', '(site-wide)',
        `${distinctVisible.length} different phone numbers visible across the site`,
        distinctVisible.map(p => `${p} (on ${[...new Set(visiblePhones.get(p))].join(', ')})`).join('; '),
        'NAP consistency is a local ranking trust signal; conflicting numbers confuse customers and directories. (Multiple numbers can be legitimate — departments, mobile + landline — then label them.)',
        'MANUAL: pick the primary number, use it identically everywhere (footer, contact, schema, Google Business Profile), and label any secondary numbers.',
        ['List every place a number appears.', 'Standardise format and digits.', 'Update schema + GBP to match.'],
        'Re-run intel local — one primary number remains'));
    for (const sp of schemaPhones)
      if (distinctVisible.length && !distinctVisible.some(v => v.endsWith(sp.slice(-9)) || sp.endsWith(v.slice(-9))))
        issues.push(makeIssue('local-nap-schema-mismatch', 'high', '(site-wide)',
          'Schema telephone does not match any visible phone number',
          `Schema: ${sp}; visible: ${distinctVisible.join(', ') || 'none'}`,
          'Search engines cross-check schema against page text; a mismatch reads as stale or spammy data.',
          'MANUAL: make schema telephone identical to the number visitors see (same digits, international format).',
          ['Compare schema vs footer/contact numbers.', 'Fix the wrong one.', 'Redeploy.'],
          'Re-run intel local'));
    if (schemaNames.size > 1)
      issues.push(makeIssue('local-nap-name-variants', 'medium', '(site-wide)',
        `Business name varies in schema: ${[...schemaNames].join(' vs ')}`,
        [...schemaNames].join(' | '),
        'Name variants split your entity across directories and local results.',
        'MANUAL: use one exact business name in schema, page text, and Google Business Profile.',
        ['Choose the canonical name.', 'Update every schema block.', 'Redeploy.'],
        'Re-run intel local'));
    if (schemaAddresses.size > 1)
      issues.push(makeIssue('local-nap-address-variants', 'medium', '(site-wide)',
        `${schemaAddresses.size} different schema addresses`, [...schemaAddresses].join(' | '),
        'Multiple addresses are fine for multiple locations — then each needs its own page + schema. One location with variant addresses is a trust problem.',
        'MANUAL: one address per location page; identical formatting everywhere else.',
        ['Audit location pages.', 'Standardise address format.', 'Redeploy.'],
        'Re-run intel local'));
    const hasMapLink = pages.some(pg => (pg.anchors || []).some(a =>
      /google\.[^/]+\/maps|maps\.google|g\.page|goo\.gl\/maps/i.test(a.href || '')));
    if (!hasMapLink)
      issues.push(makeIssue('local-map-link', 'low', pages[0]?.url || '/',
        'No Google Maps / Business Profile link found',
        'No anchor points at google.com/maps, g.page or a maps short link',
        'A maps link helps visitors get directions and reinforces the entity connection. (Your GBP itself is managed in Google, not here.)',
        'MANUAL: add your real Google Maps / Business Profile link on the contact page. Mendserp cannot create or verify your GBP listing.',
        ['Open your Business Profile, copy the share link.', 'Add it to the contact page/footer.', 'Redeploy.'],
        'Re-run intel local'));
    tables.push({ title: 'Local NAP evidence', headers: ['Signal', 'Observed'],
      rows: [['LocalBusiness schema blocks', localNodes.length],
        ['Schema names', [...schemaNames].join(' | ') || '—'],
        ['Schema phones', [...schemaPhones].join(', ') || '—'],
        ['Visible phones', distinctVisible.join(', ') || '—'],
        ['Schema addresses', [...schemaAddresses].join(' | ') || '—'],
        ['Maps/GBP link', hasMapLink ? 'present' : 'missing']] });
  }

  if (doEcom) {
    const productPages = pages.filter(pg => schemaNodes(pg).some(n => typesOf(n).includes('Product')) ||
      /\/product|\/item|\/p\//i.test(pg.url) || /add to cart/i.test(pg.text || ''));
    for (const pg of productPages) {
      const products = schemaNodes(pg).filter(n => typesOf(n).includes('Product'));
      if (!products.length) {
        issues.push(makeIssue('ecom-product-schema-missing', 'high', pg.url,
          'Product-like page has no Product schema',
          `${pg.url} looks like a product page (URL/cart signals) with no Product JSON-LD`,
          'Product rich results (price, availability, rating in search) require Product + Offer structured data.',
          'MANUAL skeleton — true values only, never invented prices/ratings:\n' +
            JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product',
              name: pg.title || 'MANUAL: product name',
              image: pg.ogImage || 'MANUAL: image URL',
              offers: { '@type': 'Offer', price: 'MANUAL', priceCurrency: 'MANUAL: BDT/USD…',
                availability: 'https://schema.org/InStock' } }, null, 2),
          ['Fill MANUAL fields from the real product data.', 'Generate it from your catalogue, not by hand per page.', 'Validate and redeploy.'],
          'Rich Results Test detects the Product with price + availability'));
        continue;
      }
      for (const node of products) {
        const offers = [].concat(node.offers || []);
        const missing = [];
        if (!node.name) missing.push('name');
        if (!node.image) missing.push('image');
        if (!node.description) missing.push('description');
        if (!node.brand) missing.push('brand');
        if (!node.sku && !node.mpn && !node.gtin && !node.gtin13) missing.push('sku/mpn/gtin');
        if (!offers.length) missing.push('offers');
        for (const offer of offers) {
          if (offer.price == null && offer.lowPrice == null) missing.push('offers.price');
          if (!offer.priceCurrency) missing.push('offers.priceCurrency');
          if (!offer.availability) missing.push('offers.availability');
          else if (!/schema\.org\/(InStock|OutOfStock|PreOrder|BackOrder|Discontinued|SoldOut|LimitedAvailability|OnlineOnly|InStoreOnly)/.test(String(offer.availability)))
            issues.push(makeIssue('ecom-availability-value', 'medium', pg.url,
              `Invalid availability value "${offer.availability}"`,
              `Product "${node.name || pg.title}" offers.availability = ${offer.availability}`,
              'Availability must be a schema.org enumeration URL; free text is ignored by rich-result parsers.',
              '"availability": "https://schema.org/InStock"  <!-- or OutOfStock / PreOrder -->',
              ['Replace with the correct enumeration URL.', 'Redeploy.'],
              'Rich Results Test shows availability'));
          const outOfStock = /OutOfStock|SoldOut|Discontinued/i.test(String(offer.availability || ''));
          if (outOfStock && /add to cart|buy now/i.test(pg.text || ''))
            issues.push(makeIssue('ecom-stock-mismatch', 'high', pg.url,
              'Schema says out of stock but the page shows Add to Cart / Buy Now',
              `availability=${offer.availability}; page text contains a buy action`,
              'Contradictory stock signals get rich results suppressed and frustrate buyers.',
              'MANUAL: make schema availability and the visible buy button agree — generated from the same inventory source.',
              ['Find why they diverged (cache? manual schema?).', 'Generate both from inventory data.', 'Redeploy.'],
              'Re-run intel ecommerce'));
          if (offer.price != null) {
            const visible = [...String(pg.text || '').matchAll(/(?:৳|BDT|Tk\.?|\$|USD|€|£)\s?([\d,]+(?:\.\d{1,2})?)/gi)]
              .map(m => parseFloat(m[1].replace(/,/g, '')));
            const schemaPrice = parseFloat(String(offer.price).replace(/,/g, ''));
            if (visible.length && Number.isFinite(schemaPrice) &&
                !visible.some(v => Math.abs(v - schemaPrice) < 0.01))
              issues.push(makeIssue('ecom-price-mismatch', 'high', pg.url,
                `Schema price ${offer.price} ${offer.priceCurrency || ''} not found in visible prices`,
                `Visible prices: ${visible.slice(0, 6).join(', ')}; schema: ${schemaPrice}`,
                'Price mismatches between schema and page are a rich-result spam signal and erode buyer trust.',
                'MANUAL: generate offers.price from the same source as the displayed price.',
                ['Trace both values to their data source.', 'Unify them.', 'Redeploy.'],
                'Re-run intel ecommerce'));
          }
        }
        if (node.aggregateRating && !node.aggregateRating.reviewCount && !node.aggregateRating.ratingCount)
          issues.push(makeIssue('ecom-rating-incomplete', 'medium', pg.url,
            'aggregateRating without reviewCount/ratingCount',
            `ratingValue=${node.aggregateRating.ratingValue ?? '?'}, no count`,
            'Ratings without counts are ineligible for stars and look fabricated. Never invent ratings or counts.',
            'MANUAL: add the true reviewCount from your review system — or remove aggregateRating entirely.',
            ['Pull the real count.', 'Or remove the rating block.', 'Redeploy.'],
            'Rich Results Test validates the rating'));
        if (missing.length)
          issues.push(makeIssue('ecom-product-schema-incomplete', 'medium', pg.url,
            `Product schema missing: ${[...new Set(missing)].join(', ')}`,
            `Product "${node.name || pg.title || 'unnamed'}" declares ${Object.keys(node).filter(k => !k.startsWith('@')).join(', ')}`,
            'Complete Product data (brand, identifiers, offer details) is what merchant listings and rich results are built from.',
            'MANUAL: add the true values from your catalogue for: ' + [...new Set(missing)].join(', ') + '. Never invent identifiers, prices or ratings.',
            ['Extend the catalogue -> schema template.', 'Redeploy.', 'Validate a sample product.'],
            'Rich Results Test: Product with no missing recommended fields'));
      }
      if (!schemaNodes(pg).some(n => typesOf(n).includes('BreadcrumbList')))
        issues.push(makeIssue('ecom-breadcrumb-missing', 'low', pg.url,
          'Product page has no BreadcrumbList schema',
          `${pg.url} has Product schema but no breadcrumb trail`,
          'Breadcrumbs replace the raw URL in search results and clarify category structure.',
          'Add BreadcrumbList JSON-LD matching the visible breadcrumb (Home > Category > Product).',
          ['Generate breadcrumbs from the category path.', 'Redeploy.'],
          'Rich Results Test detects BreadcrumbList'));
    }
    // Faceted navigation + pagination across all anchors/page URLs.
    const facetLinks = new Map(), pageLinks = new Map();
    for (const pg of pages) {
      for (const a of pg.anchors || []) {
        try {
          const u = new URL(a.href, 'https://mendserp.local' + (pg.url.startsWith('/') ? pg.url : '/'));
          const params = [...u.searchParams.keys()].map(k => k.toLowerCase());
          const facets = params.filter(k => FACET_PARAMS.includes(k));
          const paging = params.filter(k => PAGE_PARAMS.includes(k));
          if (facets.length) facetLinks.set(u.pathname + '?' + facets.join('+'),
            (facetLinks.get(u.pathname + '?' + facets.join('+')) || 0) + 1);
          if (paging.length) pageLinks.set(u.pathname, (pageLinks.get(u.pathname) || 0) + 1);
        } catch { /* ignore */ }
      }
    }
    const facetTotal = [...facetLinks.values()].reduce((s, n) => s + n, 0);
    if (facetTotal >= 5)
      issues.push(makeIssue('ecom-faceted-urls', 'medium', '(site-wide)',
        `${facetTotal} faceted/filter URLs linked (${facetLinks.size} pattern(s))`,
        [...facetLinks.entries()].slice(0, 5).map(([k, v]) => `${k} x${v}`).join('; '),
        'Every filter/sort combination is a crawlable near-duplicate. Uncontrolled facets explode crawl budget and dilute category rankings.',
        'Pick ONE strategy per facet type: (a) canonical facet URLs to the clean category, (b) robots.txt Disallow for sort/tracking params, or (c) noindex,follow on facet pages. Keep valuable landing facets (e.g. brand+category with real demand) indexable with unique copy.',
        ['List facet params and their search demand.', 'Apply canonical/robots/noindex per type.', 'Keep facet URLs out of the sitemap.', 'Monitor crawl stats after deploy.'],
        'Re-run intel ecommerce; crawl shows facet URLs canonicalised/blocked as chosen'));
    for (const pg of pages) {
      let u; try { u = new URL(pg.url, 'https://mendserp.local'); } catch { continue; }
      const params = [...u.searchParams.keys()].map(k => k.toLowerCase());
      const isFacet = params.some(k => FACET_PARAMS.includes(k));
      const pageNum = PAGE_PARAMS.map(k => u.searchParams.get(k)).find(Boolean);
      if (isFacet && pg.canonical) {
        const canonPath = normalizePath(pg.canonical);
        if (canonPath === normalizePath(pg.url) && pg.canonical.includes('?'))
          issues.push(makeIssue('ecom-facet-canonical-self', 'medium', pg.url,
            'Faceted URL canonicalises to itself (with query string)',
            `${pg.url} canonical -> ${pg.canonical}`,
            'Self-canonical facets ask search engines to index every filter combination as its own page.',
            'Canonicalise to the clean category URL (no facet params), unless this facet is a deliberate landing page with unique content.',
            ['Change the canonical template for facet pages.', 'Redeploy.'],
            'View source: canonical has no facet params'));
      }
      if (pageNum && +pageNum > 1 && pg.canonical && !/[?&](page|p|paged|pg)=/.test(pg.canonical))
        issues.push(makeIssue('ecom-pagination-canonical', 'high', pg.url,
          `Paginated page ${pageNum} canonicalises to page 1`,
          `${pg.url} canonical -> ${pg.canonical}`,
          'Canonicalising page 2+ to page 1 tells search engines those products do not exist — deep catalogue items lose their only discovery path.',
          'Self-canonical each paginated page (canonical includes ?page=N), link pages with crawlable <a href>, and keep products linked from categories/sitemap too.',
          ['Fix the canonical template for paginated lists.', 'Ensure next/prev are real links.', 'Redeploy.'],
          'View source on page 2: canonical points to page 2 itself'));
    }
    if (pageLinks.size) {
      const anyRelNext = pages.some(pg => /rel\s*=\s*["'][^"']*\bnext\b/i.test(pg.html || ''));
      tables.push({ title: 'Pagination evidence', headers: ['Signal', 'Observed'],
        rows: [['Paginated link patterns', [...pageLinks.entries()].map(([k, v]) => `${k} x${v}`).join('; ')],
          ['rel=next present', anyRelNext ? 'yes' : 'no (Google ignores it since 2019; crawlable links + self-canonicals matter most)']] });
    }
    tables.push({ title: 'E-commerce evidence', headers: ['Signal', 'Observed'],
      rows: [['Product schema blocks', productNodes.length],
        ['Product-like pages', productPages.length],
        ['Faceted links', facetTotal],
        ['Facet patterns', [...facetLinks.keys()].slice(0, 8).join('; ') || '—']] });
  }

  if (!doLocal && !doEcom)
    issues.push(makeIssue('local-ecom-not-detected', 'low', pages[0]?.url || '/',
      'No local-business or e-commerce signals detected',
      'No LocalBusiness/Product schema, cart, or contact-phone patterns found',
      'This depth check only applies to local and shop sites; forcing it would produce noise.',
      'If this IS a local/shop site, add LocalBusiness or Product schema first, or force: mendserp intel local <dir> / intel ecommerce <dir>.',
      ['Confirm the site type.', 'Add the base schema.', 'Re-run.'],
      'Re-run with the forced command'));
  return {
    kind: mode === 'local' ? 'local' : mode === 'ecommerce' ? 'ecommerce' : 'local-ecommerce',
    title: 'Local / e-commerce depth (#20)',
    health: depthHealth(issues),
    summary: { pages: pages.length, mode,
      'local checked': doLocal ? 'yes' : 'no', 'ecommerce checked': doEcom ? 'yes' : 'no',
      'LocalBusiness blocks': localNodes.length, 'Product blocks': productNodes.length,
      issues: issues.length, 'healthPct': depthHealth(issues) },
    tables, issues: sortIssues(issues),
  };
}

// ------------------------------------------------------- #25 llms.txt
// Generate from real page facts only (titles/descriptions/URLs already
// on the site). Validate structure + link honesty. llms.txt is a
// discovery aid some AI tools read; it is not a ranking factor and
// Google has said it does not use it — the report says so plainly.
export function generateLlmsTxt(pages, { base = null, siteName = null, description = null } = {}) {
  const origin = base ? base.replace(/\/$/, '') : '';
  const home = pages.find(pg => normalizePath(pg.url) === '/') || pages[0] || {};
  const name = siteName || home.ogSiteName || (home.title || 'Website').split(/[|–—-]/)[0].trim();
  const desc = description || home.description || null;
  const abs = pg => /^https?:\/\//i.test(pg.url) ? pg.url : origin + (pg.url.startsWith('/') ? pg.url : '/' + pg.url);
  const inlinks = new Map();
  for (const pg of pages) for (const a of pg.anchors || []) {
    const p = normalizePath(a.href, 'https://mendserp.local' + (pg.url.startsWith('/') ? pg.url : '/'));
    if (p) inlinks.set(p, (inlinks.get(p) || 0) + 1);
  }
  const ranked = [...pages].sort((a, b) =>
    (inlinks.get(normalizePath(b.url)) || 0) - (inlinks.get(normalizePath(a.url)) || 0));
  const optional = ranked.filter(pg => /privacy|terms|legal|cookie|imprint/i.test(pg.url));
  const main = ranked.filter(pg => !optional.includes(pg));
  const line = pg => `- [${(pg.title || pg.url).replace(/[\[\]]/g, '')}](${abs(pg)})` +
    (pg.description ? `: ${pg.description.replace(/\s+/g, ' ').slice(0, 160)}` : '');
  const parts = [`# ${name}`, ''];
  if (desc) parts.push(`> ${desc.replace(/\s+/g, ' ')}`, '');
  parts.push('## Pages', '', ...main.slice(0, 100).map(line), '');
  if (optional.length) parts.push('## Optional', '', ...optional.map(line), '');
  return parts.join('\n').trimEnd() + '\n';
}
export function validateLlmsTxt(text, { knownUrls = null } = {}) {
  const issues = [];
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/);
  const links = [];
  for (const line of lines) {
    const m = line.match(/^\s*-\s*\[([^\]]+)\]\(([^)\s]+)\)\s*(?::\s*(.*))?$/);
    if (m) links.push({ title: m[1], url: m[2], note: m[3] || null });
  }
  const h1 = lines.find(l => /^#\s+\S/.test(l));
  if (!h1)
    issues.push(makeIssue('llms-no-h1', 'high', 'llms.txt',
      'llms.txt has no H1 site name', 'First heading (# Name) is missing',
      'The llms.txt format starts with an H1 naming the site; parsers key off it.',
      '# Your Site Name\n\n> One-sentence summary of what the site is.',
      ['Add the H1 + summary at the top.', 'Redeploy at /llms.txt.'],
      'mendserp intel llms <dir> validates clean'));
  if (!lines.some(l => /^>\s+\S/.test(l)))
    issues.push(makeIssue('llms-no-summary', 'medium', 'llms.txt',
      'llms.txt has no blockquote summary', 'No "> summary" line found',
      'The summary tells AI tools what the site is before they follow links.',
      '> MANUAL: one honest sentence about what this site offers.',
      ['Add the summary under the H1.', 'Redeploy.'], 'Re-run intel llms'));
  if (!lines.some(l => /^##\s+\S/.test(l)))
    issues.push(makeIssue('llms-no-sections', 'medium', 'llms.txt',
      'llms.txt has no ## sections', 'Links are not grouped under section headings',
      'Sections (## Pages, ## Docs, ## Optional) let tools prioritise what to read.',
      '## Pages\n\n- [Page title](https://your-domain/page): short note',
      ['Group links under ## headings.', 'Redeploy.'], 'Re-run intel llms'));
  if (!links.length)
    issues.push(makeIssue('llms-no-links', 'high', 'llms.txt',
      'llms.txt contains no markdown links', 'Expected "- [Title](https://…)" lines',
      'Without links there is nothing for an AI tool to discover.',
      'Generate one from your real pages: mendserp intel llms <dir> --write',
      ['Run the generator.', 'Review every link.', 'Deploy at /llms.txt.'],
      'Re-run intel llms'));
  const seen = new Set(), dup = [], relative = [], dead = [], noNote = [];
  const knownPaths = knownUrls ? new Set(knownUrls.map(u => normalizePath(typeof u === 'string' ? u : u.url))) : null;
  for (const l of links) {
    if (seen.has(l.url)) dup.push(l.url);
    seen.add(l.url);
    if (!/^https?:\/\//i.test(l.url)) relative.push(l.url);
    if (!l.note) noNote.push(l.title);
    if (knownPaths && !knownPaths.has(normalizePath(l.url))) dead.push(l.url);
  }
  if (dup.length)
    issues.push(makeIssue('llms-duplicate-links', 'low', 'llms.txt',
      `${dup.length} duplicate link(s) in llms.txt`, dup.slice(0, 5).join(', '),
      'Duplicates waste the reader\'s context budget.',
      'Remove the repeated lines.',
      ['Dedupe the list.', 'Redeploy.'], 'Re-run intel llms'));
  if (relative.length)
    issues.push(makeIssue('llms-relative-links', 'medium', 'llms.txt',
      `${relative.length} relative link(s) in llms.txt`, relative.slice(0, 5).join(', '),
      'llms.txt is read out of context; relative URLs cannot be resolved reliably.',
      'Use absolute https:// URLs for every link.',
      ['Rewrite links as absolute URLs.', 'Redeploy.'], 'Re-run intel llms'));
  if (dead.length)
    issues.push(makeIssue('llms-dead-links', 'high', 'llms.txt',
      `${dead.length} llms.txt link(s) point at pages not in the known URL list`,
      dead.slice(0, 8).join(', '),
      'Dead links send AI tools (and their users) to 404s and undermine trust in the file.',
      'Remove or retarget each dead link to a live page.',
      ['Check each URL.', 'Fix or delete the line.', 'Redeploy.'],
      'Re-run intel llms with --known sitemap.xml'));
  if (links.length > 200)
    issues.push(makeIssue('llms-too-many-links', 'low', 'llms.txt',
      `llms.txt lists ${links.length} links`, 'Over 200 links dilutes the "key pages" purpose',
      'llms.txt is a curated map, not a sitemap dump; tools truncate long files.',
      'Keep the ~50-100 most important pages; move the rest to sitemap.xml (already the machine list).',
      ['Trim to key pages.', 'Redeploy.'], 'Re-run intel llms'));
  if (noNote.length && links.length)
    issues.push(makeIssue('llms-missing-notes', 'low', 'llms.txt',
      `${noNote.length} link(s) have no ": note" description`, noNote.slice(0, 5).join(', '),
      'Notes help tools choose which page answers a question without fetching all of them.',
      '- [Title](https://…): one-line honest description (reuse the meta description)',
      ['Add notes from each page\'s meta description.', 'Redeploy.'], 'Re-run intel llms'));
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + (SEV_COST[i.severity] || 1) * 2, 0));
  return {
    kind: 'llms', title: 'llms.txt generate + validate (#25)',
    health: score,
    summary: { links: links.length, sections: lines.filter(l => /^##\s/.test(l)).length,
      issues: issues.length, 'healthPct': score,
      honesty: 'llms.txt is a discovery aid some AI tools read. It is not a ranking factor; Google has said it does not use it. Keep it accurate or do not ship it.' },
    tables: [{ title: 'llms.txt links', headers: ['Title', 'URL', 'Note'],
      rows: links.slice(0, 100).map(l => [l.title, l.url, l.note || '—']) }],
    issues: sortIssues(issues), links,
  };
}
