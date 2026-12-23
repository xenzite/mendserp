// Mendserp v1.2 "Logs + AI" (original implementation, zero dependencies).
//
//   #10 server-log analyser — Apache/Nginx combined+common, Cloudflare
//       Logpush JSON lines, Vercel JSON lines. Google/Bing/AI bots, crawl
//       waste, orphan/uncrawled vs crawl+sitemap, UA-spoof warnings.
//       LOCAL ONLY: log files are read from disk and never uploaded.
//   #22 AI citability score — per-page, weighted, exact fix per gap.
//   #23 AI bot analytics — from logs + robots.txt blocked/allowed verdicts.
//   #12 Core Web Vitals lab — Mendserp's own headless-Chrome measurement
//       (CDP over a hand-rolled WebSocket client; nothing downloaded),
//       LCP/CLS/TBT + asset cache/compression/image analysis, optional
//       PageSpeed Insights field data with YOUR key (BYOK), honestly
//       labelled FIELD (CrUX) vs LAB (single run).
//   #11 custom extraction — CSS-selector subset + regex rules -> CSV/JSON.
//   #17 monitoring/alerts — local cron/CI plan, drift evaluation, webhook /
//       Telegram / email payload generation; sending happens ONLY when the
//       matching env vars are configured. Secrets never enter the repo,
//       reports, or payload files.
//
// Every analyzer returns the intel shape {kind,title,health,summary,
// tables,issues,...} so Markdown/HTML/JSON/CSV renderers are shared, and
// every issue is Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify with proof.
import { enrichIssueGuide } from './guide.mjs';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import net from 'node:net';
import { parseHtml, decode, escapeHtml } from './seo.mjs';
import { parseRobots, robotsAllows, parseSitemap } from './crawl.mjs';
import { nodeId } from './intel.mjs';
import { findChrome, CHROME_INSTRUCTIONS } from './render.mjs';

export const LOGS_AI_VERSION = '1.2.0';
const round1 = n => Math.round(n * 10) / 10;
const pct = (a, b) => b ? round1(100 * a / b) : 0;
function makeIssue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem,
      exactChange: solution, why, verify } });
}
const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
const sortIssues = issues => issues.sort((a, b) =>
  sevRank[a.severity] - sevRank[b.severity] || String(a.page).localeCompare(String(b.page)) || a.id.localeCompare(b.id));

// ------------------------------------------------------------------- bots
// purpose: search = indexes for search results; ai-search = fetches to
// answer/cite now; ai-training = collects training data; ai-user = fetches
// because a user asked the assistant; other = SEO/misc crawlers.
export const BOT_CATALOG = [
  { token: 'googlebot', name: 'Googlebot', family: 'google', purpose: 'search' },
  { token: 'googleother', name: 'GoogleOther', family: 'google', purpose: 'other' },
  { token: 'google-extended', name: 'Google-Extended', family: 'google', purpose: 'ai-training' },
  { token: 'bingbot', name: 'Bingbot', family: 'bing', purpose: 'search' },
  { token: 'duckduckbot', name: 'DuckDuckBot', family: 'search', purpose: 'search' },
  { token: 'yandexbot', name: 'YandexBot', family: 'search', purpose: 'search' },
  { token: 'baiduspider', name: 'Baiduspider', family: 'search', purpose: 'search' },
  { token: 'applebot-extended', name: 'Applebot-Extended', family: 'apple', purpose: 'ai-training' },
  { token: 'applebot', name: 'Applebot', family: 'apple', purpose: 'search' },
  { token: 'gptbot', name: 'GPTBot', family: 'openai', purpose: 'ai-training' },
  { token: 'oai-searchbot', name: 'OAI-SearchBot', family: 'openai', purpose: 'ai-search' },
  { token: 'chatgpt-user', name: 'ChatGPT-User', family: 'openai', purpose: 'ai-user' },
  { token: 'claudebot', name: 'ClaudeBot', family: 'anthropic', purpose: 'ai-training' },
  { token: 'claude-web', name: 'Claude-Web', family: 'anthropic', purpose: 'ai-user' },
  { token: 'anthropic-ai', name: 'anthropic-ai', family: 'anthropic', purpose: 'ai-training' },
  { token: 'perplexitybot', name: 'PerplexityBot', family: 'perplexity', purpose: 'ai-search' },
  { token: 'perplexity-user', name: 'Perplexity-User', family: 'perplexity', purpose: 'ai-user' },
  { token: 'ccbot', name: 'CCBot', family: 'commoncrawl', purpose: 'ai-training' },
  { token: 'bytespider', name: 'Bytespider', family: 'bytedance', purpose: 'ai-training' },
  { token: 'amazonbot', name: 'Amazonbot', family: 'amazon', purpose: 'ai-training' },
  { token: 'meta-externalagent', name: 'Meta-ExternalAgent', family: 'meta', purpose: 'ai-training' },
  { token: 'meta-externalfetcher', name: 'Meta-ExternalFetcher', family: 'meta', purpose: 'ai-user' },
  { token: 'cohere-ai', name: 'cohere-ai', family: 'cohere', purpose: 'ai-training' },
  { token: 'diffbot', name: 'Diffbot', family: 'diffbot', purpose: 'ai-training' },
  { token: 'ai2bot', name: 'AI2Bot', family: 'ai2', purpose: 'ai-training' },
  { token: 'timpibot', name: 'Timpibot', family: 'timpi', purpose: 'ai-search' },
  { token: 'ahrefsbot', name: 'AhrefsBot', family: 'seo', purpose: 'other' },
  { token: 'semrushbot', name: 'SemrushBot', family: 'seo', purpose: 'other' },
  { token: 'mj12bot', name: 'MJ12bot', family: 'seo', purpose: 'other' },
  { token: 'dotbot', name: 'DotBot', family: 'seo', purpose: 'other' },
];
export const AI_PURPOSES = ['ai-search', 'ai-training', 'ai-user'];
// Classify a User-Agent string. UA is a CLAIM, never proof of identity —
// `verified` is always false here; real verification needs reverse DNS or
// the operator's published IP ranges, which a local log file cannot prove.
export function classifyUa(ua = '') {
  const low = String(ua).toLowerCase();
  for (const bot of BOT_CATALOG)
    if (low.includes(bot.token)) return { ...bot, isBot: true, verified: false };
  if (/\b(bot|crawler|spider|slurp|headless|curl|wget|python-requests|go-http-client)\b/i.test(ua))
    return { token: 'unknown-bot', name: 'Unknown bot/tool', family: 'unknown', purpose: 'other', isBot: true, verified: false };
  return { token: null, name: 'Human / browser', family: 'human', purpose: 'human', isBot: false, verified: false };
}
// Spoof suspicion heuristics (warnings, not verdicts): a famous bot name in
// a UA that does not look like that bot's real UA, one IP claiming several
// bot identities, or a "search bot" doing things search bots do not do.
export function spoofSuspicions(entry, ipBots = null) {
  const out = [], ua = entry.ua || '', bot = entry.bot;
  if (!bot?.isBot) return out;
  if (bot.token === 'googlebot' && !/compatible;\s*Googlebot\/\d/i.test(ua) && !/Googlebot-Image|Googlebot-News|Googlebot-Video|Mediapartners-Google|AdsBot-Google/i.test(ua))
    out.push('UA claims Googlebot but lacks the real "compatible; Googlebot/2.1; +http://www.google.com/bot.html" shape');
  if (bot.token === 'bingbot' && !/compatible;\s*bingbot\/\d/i.test(ua))
    out.push('UA claims Bingbot but lacks the real "compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm" shape');
  if (bot.purpose === 'search' && entry.method && entry.method !== 'GET' && entry.method !== 'HEAD')
    out.push(`search bot using ${entry.method} (real search crawlers fetch with GET/HEAD)`);
  if (bot.purpose === 'search' && /\/(wp-login|login|admin|checkout|cart|account)(\/|$|\?)/i.test(entry.path || ''))
    out.push('search bot requesting a login/admin/checkout path');
  if (ipBots && ipBots.size > 1)
    out.push(`same IP claims ${ipBots.size} bot identities (${[...ipBots].join(', ')})`);
  if (entry.ip && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|::1)/.test(entry.ip) && bot.family !== 'unknown')
    out.push('famous-bot UA from a private/loopback IP (local test or spoof, not the real crawler)');
  return out;
}

// ------------------------------------------------------------ log parsing
const COMBINED = /^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) ([^"]*?) HTTP\/[\d.]+" (\d{3}) (\S+)(?: "([^"]*)" "([^"]*)")?/;
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
export function parseApacheTime(s) {
  const m = String(s || '').match(/(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-]\d{4})/);
  if (!m) { const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d.toISOString(); }
  const [, dd, mon, yyyy, hh, mm, ss, tz] = m;
  const off = (tz[0] === '-' ? -1 : 1) * (+tz.slice(1, 3) * 60 + +tz.slice(3));
  const utc = Date.UTC(+yyyy, MONTHS[mon] ?? 0, +dd, +hh, +mm, +ss) - off * 60000;
  return new Date(utc).toISOString();
}
function pathOf(raw) {
  try { const u = new URL(raw, 'https://mendserp.local'); return u.pathname + u.search; }
  catch { return String(raw || '/'); }
}
function finish(e) {
  e.path = pathOf(e.url || e.path || '/');
  e.bot = classifyUa(e.ua);
  return e;
}
// One line -> normalized entry or null. Formats: apache/nginx combined or
// common (same shape), Cloudflare Logpush JSON, Vercel JSON (request logs /
// drain). JSON objects are field-mapped by their well-known key names.
export function parseLogLine(line) {
  const s = String(line || '').trim();
  if (!s) return null;
  if (s.startsWith('{')) {
    let o; try { o = JSON.parse(s); } catch { return null; }
    // Cloudflare Logpush (HTTP requests dataset)
    if (o.ClientRequestURI || o.EdgeResponseStatus != null || o.ClientIP) {
      return finish({ format: 'cloudflare', ip: o.ClientIP || null,
        time: o.EdgeStartTimestamp ? new Date(o.EdgeStartTimestamp / 1e6).toISOString()
          : o.Datetime || null,
        method: o.ClientRequestMethod || 'GET',
        url: (o.ClientRequestHost ? `https://${o.ClientRequestHost}` : '') + (o.ClientRequestURI || '/'),
        host: o.ClientRequestHost || null, status: +o.EdgeResponseStatus || 0,
        bytes: +o.EdgeResponseBytes || 0, ua: o.ClientRequestUserAgent || '',
        referer: o.ClientRequestReferer || '', cache: o.CacheCacheStatus || null,
        country: o.ClientCountry || null });
    }
    // Vercel log drain / request log JSON
    if (o.requestId || o.deploymentId || o.proxy || o.source === 'lambda' || o.host && o.path && o.statusCode != null) {
      const p = o.proxy || {};
      return finish({ format: 'vercel', ip: o.ip || p.clientIp || null,
        time: o.timestamp ? new Date(o.timestamp).toISOString() : null,
        method: o.method || p.method || 'GET',
        url: (o.host || p.host ? `https://${o.host || p.host}` : '') + (o.path || p.path || '/'),
        host: o.host || p.host || null, status: +(o.statusCode ?? p.statusCode) || 0,
        bytes: +o.responseByteSize || +p.responseByteSize || 0,
        ua: o.userAgent || p.userAgent || '', referer: o.referer || '',
        cache: p.cacheId ? 'hit' : null, region: p.region || o.region || null });
    }
    // Generic JSON access log (nginx log_format json, custom pipelines)
    const g = (...keys) => { for (const k of keys) if (o[k] != null) return o[k]; return null; };
    const url = g('url', 'uri', 'request_uri', 'path', 'request');
    if (url == null) return null;
    return finish({ format: 'json', ip: g('ip', 'remote_addr', 'client_ip', 'remoteAddr'),
      time: g('time', 'timestamp', 'time_iso8601', '@timestamp'),
      method: g('method', 'request_method') || 'GET', url: String(url).split(' ')[1] || String(url),
      host: g('host', 'http_host'), status: +g('status', 'status_code', 'code') || 0,
      bytes: +g('bytes', 'body_bytes_sent', 'size', 'response_size') || 0,
      ua: g('ua', 'user_agent', 'http_user_agent', 'userAgent') || '',
      referer: g('referer', 'referrer', 'http_referer') || '' });
  }
  const m = s.match(COMBINED);
  if (m) return finish({ format: 'combined', ip: m[1], time: parseApacheTime(m[2]),
    method: m[3], url: m[4], host: null, status: +m[5],
    bytes: m[6] === '-' ? 0 : +m[6] || 0, referer: m[7] || '', ua: m[8] || '' });
  return null;
}
export function parseLogs(text, { maxLines = 200000 } = {}) {
  const lines = String(text || '').split(/\r?\n/);
  const entries = [], formats = {};
  let skipped = 0;
  for (const line of lines.slice(0, maxLines)) {
    if (!line.trim()) continue;
    const e = parseLogLine(line);
    if (!e) { skipped++; continue; }
    formats[e.format] = (formats[e.format] || 0) + 1;
    entries.push(e);
  }
  return { entries, skipped, formats, truncated: lines.length > maxLines,
    totalLines: lines.filter(l => l.trim()).length };
}
// Known-URL set from a sitemap.xml, a Mendserp crawl/audit JSON, or a plain
// one-URL-per-line list — the "should be crawled" side of orphan analysis.
export function knownUrlsFrom(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.startsWith('{') || s.startsWith('[')) {
    try {
      const o = JSON.parse(s), urls = new Set();
      const walk = x => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) return x.forEach(walk);
        for (const k of ['url', 'loc', 'finalUrl', 'canonical'])
          if (typeof x[k] === 'string' && /^https?:\/\//.test(x[k])) urls.add(x[k]);
        for (const v of Object.values(x)) walk(v);
      };
      walk(o); return [...urls];
    } catch { /* fall through to line list */ }
  }
  if (/<(urlset|sitemapindex)[\s>]/i.test(s))
    return parseSitemap(s).entries.map(e => e.loc).filter(Boolean);
  return s.split(/\r?\n/).map(l => l.trim()).filter(l => /^https?:\/\//.test(l) || l.startsWith('/'));
}
const ASSET_RE = /\.(?:css|js|mjs|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|mp4|mp3|pdf|zip|xml|txt|json)(\?|$)/i;
const JUNK_RE = /[?&](utm_|fbclid|gclid|sort|filter|orderby|add-to-cart|replytocom|session|sid=|PHPSESSID)/i;
const urlKey = raw => { // nodeId-normalized path, query kept separately
  const p = pathOf(raw); const [path, query = ''] = p.split('?');
  return { id: nodeId(path, '/'), path, query };
};
function botTable(entries) {
  const by = new Map();
  for (const e of entries) {
    const k = e.bot.name;
    if (!by.has(k)) by.set(k, { name: k, token: e.bot.token, family: e.bot.family,
      purpose: e.bot.purpose, hits: 0, urls: new Set(), ips: new Set(), bytes: 0,
      errors: 0, lastSeen: null });
    const b = by.get(k);
    b.hits++; b.urls.add(urlKey(e.path).id); if (e.ip) b.ips.add(e.ip);
    b.bytes += e.bytes || 0; if (e.status >= 400) b.errors++;
    if (e.time && (!b.lastSeen || e.time > b.lastSeen)) b.lastSeen = e.time;
  }
  return [...by.values()].map(b => ({ ...b, urls: b.urls.size, ips: b.ips.size }))
    .sort((a, b) => b.hits - a.hits);
}

// #10 — the log analyser. knownUrls = sitemap/crawl URLs (optional).
export function analyzeLogs(entries, { knownUrls = [], skipped = 0, formats = {} } = {}) {
  const issues = [];
  const bots = entries.filter(e => e.bot.isBot);
  const humans = entries.filter(e => !e.bot.isBot);
  const searchBots = bots.filter(e => e.bot.purpose === 'search');
  const aiBots = bots.filter(e => AI_PURPOSES.includes(e.bot.purpose));
  const ipBots = new Map();
  for (const e of bots) {
    if (!e.ip) continue;
    if (!ipBots.has(e.ip)) ipBots.set(e.ip, new Set());
    ipBots.get(e.ip).add(e.bot.name);
  }
  // Crawl waste: bot hits that cannot lead to indexing/citation.
  const waste = { error404: 0, error5xx: 0, redirect: 0, asset: 0, junkParams: 0, duplicate: 0 };
  const seenBotUrl = new Map();
  for (const e of bots) {
    if (e.status === 404 || e.status === 410) waste.error404++;
    else if (e.status >= 500) waste.error5xx++;
    else if (e.status >= 300 && e.status < 400) waste.redirect++;
    else if (ASSET_RE.test(e.path)) waste.asset++;
    else if (JUNK_RE.test(e.path)) waste.junkParams++;
    const k = e.bot.name + ' ' + e.path;
    seenBotUrl.set(k, (seenBotUrl.get(k) || 0) + 1);
  }
  waste.duplicate = [...seenBotUrl.values()].reduce((s, n) => s + Math.max(0, n - 1), 0);
  const wasteHits = waste.error404 + waste.error5xx + waste.redirect + waste.asset + waste.junkParams;
  const wastePct = pct(wasteHits, bots.length);
  const topWasteUrls = [...bots.reduce((m, e) => {
    if (e.status >= 300 || ASSET_RE.test(e.path)) m.set(e.path, (m.get(e.path) || 0) + 1);
    return m;
  }, new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const statusCounts = {};
  for (const e of entries) statusCounts[e.status] = (statusCounts[e.status] || 0) + 1;
  const times = entries.map(e => e.time).filter(Boolean).sort();
  const botUrls = new Set(searchBots.concat(aiBots).map(e => urlKey(e.path).id));
  const knownIds = new Map(knownUrls.map(u => [urlKey(u).id, u]));
  const uncrawled = [...knownIds.keys()].filter(id => !botUrls.has(id));
  const orphanCrawled = [...botUrls].filter(id => knownIds.size && !knownIds.has(id) && !ASSET_RE.test(id));
  const suspects = [];
  for (const e of bots) {
    const why = spoofSuspicions(e, e.ip ? ipBots.get(e.ip) : null);
    if (why.length) suspects.push({ ip: e.ip, ua: e.ua, path: e.path, status: e.status, reasons: why });
  }
  const suspectIps = [...new Set(suspects.map(s => s.ip).filter(Boolean))];
  // ---- issues
  if (!entries.length)
    issues.push(makeIssue('logs-empty', 'high', 'access log',
      'No log lines could be parsed',
      `${skipped} line(s) skipped, 0 parsed`,
      'Without parsed hits there is no crawl evidence — check the export format.',
      'Export Apache/Nginx combined, Cloudflare Logpush JSON, or Vercel JSON lines, then re-run.',
      ['Check the file is an access log, not an error log.', 'Re-run: node scripts/intel.mjs logs access.log'],
      'Report shows parsed hits > 0.'));
  if (waste.error404)
    issues.push(makeIssue('crawl-waste-404', waste.error404 >= 20 ? 'high' : 'medium', 'bots',
      `${waste.error404} bot hit(s) landed on 404/410 pages`,
      `top wasted URLs: ${topWasteUrls.filter(([u]) => !ASSET_RE.test(u)).slice(0, 5).map(([u, n]) => `${u} (${n}x)`).join(', ') || 'see table'}`,
      'Every 404 a crawler fetches is crawl budget not spent on pages you want indexed or cited.',
      '301-redirect each still-linked dead URL to its closest live equivalent, or remove the links/sitemap entries pointing at it. Example (Nginx):\nlocation = /old-page { return 301 /new-page; }',
      ['List the 404 URLs in the table above.', 'Find who links to them (internal links, sitemap, old backlinks).', 'Redirect or unlink, then deploy.'],
      'Next log export: bot 404 hits near zero.'));
  if (waste.error5xx)
    issues.push(makeIssue('crawl-waste-5xx', 'critical', 'bots',
      `${waste.error5xx} bot hit(s) got a 5xx server error`,
      `status counts: ${Object.entries(statusCounts).filter(([s]) => +s >= 500).map(([s, n]) => `${s}:${n}`).join(' ')}`,
      '5xx during crawling can drop pages from the index and stops AI fetchers citing them.',
      'Fix the server errors first (check the error log for the same timestamps), then request re-indexing.',
      ['Match 5xx timestamps to your error log.', 'Fix and deploy.', 'Watch the next export.'],
      'Bot 5xx hits = 0 in the next export.'));
  if (waste.redirect)
    issues.push(makeIssue('crawl-waste-redirect', 'medium', 'bots',
      `${waste.redirect} bot hit(s) were redirects (3xx)`,
      `redirect share of bot hits: ${pct(waste.redirect, bots.length)}%`,
      'Redirects make crawlers fetch twice for one page and dilute internal-link signals.',
      'Update internal links, sitemap and canonicals to the final URL so bots land on 200 directly.',
      ['Take the redirecting URLs from the waste table.', 'Point internal links/sitemap at the final URLs.', 'Keep the 301s for external links.'],
      'Bot 3xx share falls in the next export.'));
  if (waste.junkParams)
    issues.push(makeIssue('crawl-waste-params', 'medium', 'bots',
      `${waste.junkParams} bot hit(s) carried tracking/filter parameters`,
      'parameters like utm_*, sort, filter, session ids create endless duplicate URLs',
      'Parameter duplicates waste crawl budget and can split indexing signals.',
      'Canonicalize parameter variants to the clean URL and block pure-junk patterns in robots.txt, e.g.:\nUser-agent: *\nDisallow: /*?*utm_\nDisallow: /*?*sort=',
      ['Confirm the canonical tag on parameter pages points to the clean URL.', 'Add robots rules only for parameters that never change content.', 'Deploy and re-export logs.'],
      'Bot hits with junk parameters drop toward zero.'));
  if (knownIds.size && uncrawled.length)
    issues.push(makeIssue('uncrawled-pages', uncrawled.length / knownIds.size > 0.3 ? 'high' : 'medium', 'sitemap/crawl',
      `${uncrawled.length} of ${knownIds.size} known URL(s) were never crawled by Google/Bing/AI bots in this log window`,
      `uncrawled: ${uncrawled.slice(0, 10).join(', ')}${uncrawled.length > 10 ? ` … +${uncrawled.length - 10} more (JSON has all)` : ''}`,
      'Pages crawlers never visit cannot be indexed or cited, however good they are.',
      'Link each uncrawled page from a crawled, relevant page (2-3 clicks from home), keep it in the sitemap, and submit the sitemap in Search Console / Bing Webmaster.',
      ['Add internal links with descriptive anchors from related crawled pages.', 'Confirm the pages return 200 and are not robots-blocked.', 'Re-check after the next crawl window.'],
      'Uncrawled count falls in the next log report.'));
  if (orphanCrawled.length)
    issues.push(makeIssue('orphan-crawled', 'medium', 'bots',
      `${orphanCrawled.length} crawled URL(s) are in neither your sitemap nor crawl set (orphans)`,
      `orphan-crawled: ${orphanCrawled.slice(0, 10).join(', ')}`,
      'Bots found pages you do not list — usually old URLs, parameter variants, or pages with no internal links.',
      'For each: if it should rank, add it to the sitemap and link it internally; if not, 301 it to the canonical page or noindex it.',
      ['Review the orphan list in the table.', 'Decide keep / redirect / noindex per URL.', 'Update sitemap + internal links.'],
      'Orphan-crawled list shrinks to intentional pages only.'));
  if (suspects.length)
    issues.push(makeIssue('ua-spoof-suspect', 'high', 'bots',
      `${suspects.length} hit(s) claim a famous bot but look suspicious (UA spoof warning)`,
      suspects.slice(0, 5).map(s => `${s.ip || '?'} ${s.path} — ${s.reasons[0]}`).join('; '),
      'A User-Agent is just a claim anyone can type. Trusting it lets scrapers pose as Googlebot to bypass rate limits or robots rules.',
      'Verify before trusting: reverse-DNS the IP (must end in googlebot.com / search.msn.com etc. and forward-confirm), or check the operator published IP ranges. Never whitelist by UA alone.',
      ['Take the suspect IPs from the JSON report.', 'Run reverse + forward DNS checks, or compare with published crawler IP ranges.', 'Rate-limit/block IPs that fail verification at your CDN/firewall.'],
      'Suspect hits stop, or are proven to be the real crawler.'));
  if (entries.length && !searchBots.length)
    issues.push(makeIssue('no-search-bot', 'high', 'bots',
      'No Googlebot/Bingbot hits in this log window',
      `${entries.length} hits parsed, 0 from search crawlers`,
      'If search crawlers never visit, new/changed pages cannot enter the index.',
      'Check robots.txt is not blocking Googlebot/Bingbot, submit your sitemap in Search Console + Bing Webmaster Tools, and confirm the log window covers enough days.',
      ['Run the audit robots check.', 'Submit sitemap in both webmaster tools.', 'Export a longer log window (7-30 days) and re-run.'],
      'Googlebot/Bingbot rows appear in the bot table.'));
  const health = entries.length
    ? Math.max(0, Math.round(100 - wastePct * 0.7 - (knownIds.size ? pct(uncrawled.length, knownIds.size) * 0.3 : 0)))
    : 0;
  return { kind: 'logs', title: 'Server log analysis (#10, local only)', health,
    localOnly: true,
    summary: { hits: entries.length, skippedLines: skipped,
      formats: Object.entries(formats).map(([k, v]) => `${k}:${v}`).join(' ') || 'none',
      botHits: bots.length, humanHits: humans.length,
      botSharePct: pct(bots.length, entries.length),
      searchBotHits: searchBots.length, aiBotHits: aiBots.length,
      crawlWastePct: wastePct, wasteHits,
      knownUrls: knownIds.size, uncrawled: uncrawled.length,
      orphanCrawled: orphanCrawled.length, spoofSuspects: suspects.length,
      window: times.length ? `${times[0]} .. ${times[times.length - 1]}` : 'no timestamps' },
    bots: botTable(entries), waste, statusCounts, uncrawled, orphanCrawled,
    suspects: suspects.slice(0, 200), suspectIps,
    tables: [
      { title: 'Who crawled you (UA claim — not verified identity)',
        headers: ['Bot / visitor', 'Purpose', 'Hits', 'Unique URLs', 'IPs', 'Errors', 'Last seen'],
        rows: botTable(entries).map(b => [b.name, b.purpose, b.hits, b.urls, b.ips, b.errors, b.lastSeen || '—']) },
      { title: 'Crawl waste (bot hits that cannot index/cite)',
        headers: ['Waste type', 'Hits', 'Share of bot hits'],
        rows: [['404/410', waste.error404], ['5xx', waste.error5xx], ['Redirect 3xx', waste.redirect],
          ['Assets (css/js/img…)', waste.asset], ['Junk parameters', waste.junkParams],
          ['Exact duplicate fetches', waste.duplicate]]
          .map(([k, n]) => [k, n, `${pct(n, bots.length)}%`]) },
      ...(topWasteUrls.length ? [{ title: 'Top wasted URLs', headers: ['URL', 'Bot hits'],
        rows: topWasteUrls }] : []),
      ...(knownIds.size ? [{ title: 'Uncrawled known URLs (in sitemap/crawl, never visited by search/AI bots)',
        headers: ['URL'], rows: uncrawled.slice(0, 100).map(u => [u]) },
        { title: 'Orphan-crawled URLs (visited, but not in sitemap/crawl)',
          headers: ['URL'], rows: orphanCrawled.slice(0, 100).map(u => [u]) }] : []),
    ],
    issues: sortIssues(issues) };
}

// #23 — AI bot analytics: log evidence x robots.txt permission.
export function analyzeAiBots(entries, { robotsTxt = null, base = 'https://example.com' } = {}) {
  const parsed = robotsTxt != null ? parseRobots(robotsTxt) : null;
  const catalog = BOT_CATALOG.filter(b => AI_PURPOSES.includes(b.purpose));
  const rows = catalog.map(bot => {
    const hits = entries.filter(e => e.bot.token === bot.token);
    const verdict = parsed ? robotsAllows(parsed, base.replace(/\/$/, '') + '/', bot.token) : null;
    return { ...bot, hits: hits.length,
      urls: new Set(hits.map(e => urlKey(e.path).id)).size,
      bytes: hits.reduce((s, e) => s + (e.bytes || 0), 0),
      errors: hits.filter(e => e.status >= 400).length,
      lastSeen: hits.map(e => e.time).filter(Boolean).sort().pop() || null,
      robots: !parsed ? 'no robots.txt given' : verdict.allowed ? 'allowed' : `blocked (${verdict.rule})`,
      topUrls: [...hits.reduce((m, e) => m.set(e.path, (m.get(e.path) || 0) + 1), new Map()).entries()]
        .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, n]) => `${u} (${n}x)`) };
  }).sort((a, b) => b.hits - a.hits);
  const issues = [];
  for (const r of rows) {
    if (r.hits && r.robots.startsWith('blocked'))
      issues.push(makeIssue('ai-bot-ignores-robots', 'high', r.name,
        `${r.name} fetched ${r.hits} hit(s) although robots.txt blocks it`,
        `${r.name}: ${r.robots}; top: ${r.topUrls.join(', ') || '—'}`,
        'Either the fetcher ignores robots.txt, or the UA is spoofed — either way the block is not working.',
        `Verify the IPs are really ${r.name} (operator IP ranges / reverse DNS). If real and unwanted, enforce at CDN/firewall by verified IP range, not by UA. Keep the robots rule:\nUser-agent: ${r.name}\nDisallow: /`,
        ['Check suspect IPs in the logs report.', 'Verify against the operator published ranges.', 'Block verified ranges at the edge if the traffic is unwanted.'],
        'Next export: zero hits, or hits proven legitimate and allowed on purpose.'));
    if (!r.hits && r.robots === 'allowed' && (r.purpose === 'ai-search' || r.purpose === 'ai-user'))
      issues.push(makeIssue('ai-bot-never-visited', 'low', r.name,
        `${r.name} (${r.purpose}) is allowed but never visited in this window`,
        `${r.name}: 0 hits, robots: allowed`,
        'AI answer engines can only cite pages their fetchers can reach and discover.',
        'Nothing to fix in robots.txt. Improve discoverability: sitemap submitted, internal links, llms.txt, and citable answer-first content (see citability report).',
        ['Confirm the log window is 7-30 days.', 'Run: node scripts/intel.mjs citability <site>', 'Re-check next window.'],
        `${r.name} rows appear, or you accept no visits yet.`));
    if (r.hits && r.errors / Math.max(r.hits, 1) > 0.2)
      issues.push(makeIssue('ai-bot-errors', 'medium', r.name,
        `${r.name} got errors on ${r.errors}/${r.hits} hits (${pct(r.errors, r.hits)}%)`,
        `top URLs: ${r.topUrls.join(', ')}`,
        'AI fetchers that hit errors skip your page and cite a competitor instead.',
        'Fix the error URLs (200 or 301 to the live equivalent), then watch the next window.',
        ['List error URLs from the logs report.', 'Fix/redirect them.', 'Re-export logs.'],
        `${r.name} error share under 5%.`));
  }
  if (!parsed)
    issues.push(makeIssue('ai-bots-no-robots', 'medium', 'robots.txt',
      'No robots.txt was given, so blocked/allowed cannot be judged',
      'pass --robots robots.txt (or run inside audit, which reads your site robots.txt)',
      'AI training vs AI search is a policy choice; without the file Mendserp cannot show your current choice.',
      'Decide per bot purpose, then write it down, e.g. allow AI search, block AI training:\nUser-agent: OAI-SearchBot\nAllow: /\nUser-agent: GPTBot\nDisallow: /',
      ['Re-run with --robots path/to/robots.txt.', 'Review each purpose row.', 'Deploy the policy you chose.'],
      'Every AI bot row shows allowed or blocked.'));
  const aiHits = rows.reduce((s, r) => s + r.hits, 0);
  const searchAi = rows.filter(r => r.purpose !== 'ai-training');
  const health = Math.round(100 * (searchAi.filter(r => r.robots !== 'blocked' && !r.robots.startsWith('blocked')).length
    / Math.max(searchAi.length, 1)));
  return { kind: 'ai-bots', title: 'AI bot analytics (#23)', health,
    summary: { aiBotHits: aiHits, aiSearchHits: rows.filter(r => r.purpose === 'ai-search').reduce((s, r) => s + r.hits, 0),
      aiTrainingHits: rows.filter(r => r.purpose === 'ai-training').reduce((s, r) => s + r.hits, 0),
      aiUserHits: rows.filter(r => r.purpose === 'ai-user').reduce((s, r) => s + r.hits, 0),
      botsSeen: rows.filter(r => r.hits).length, botsTracked: rows.length,
      robotsGiven: parsed ? 'yes' : 'no' },
    aiBots: rows,
    tables: [{ title: 'AI bots: visits x robots.txt permission (UA claim, not verified identity)',
      headers: ['Bot', 'Purpose', 'Hits', 'URLs', 'Errors', 'Robots.txt', 'Last seen'],
      rows: rows.map(r => [r.name, r.purpose, r.hits, r.urls, r.errors, r.robots, r.lastSeen || '—']) }],
    issues: sortIssues(issues) };
}

// ------------------------------------------------------- #22 citability
// Weighted checklist (weights published in docs/LOGS-AI.md). A score is a
// readiness checklist, never a promise that an AI will cite you.
export const CITABILITY_WEIGHTS = {
  'direct-answer': 18, 'question-headings': 12, 'structured-lists': 10,
  'definition': 8, 'evidence-stats': 10, 'citations': 10, 'schema': 10,
  'author-date': 8, 'chunkability': 8, 'entity-clarity': 6,
};
const QUESTION_RE = /^(what|why|how|when|where|who|which|can|does|do|is|are|should)\b/i;
export function citabilityPage(pg, { html = '', robotsTxt = null, llmsTxt = null, now = new Date() } = {}) {
  const checks = [];
  const add = (id, pass, evidence, fix) => checks.push({ id, weight: CITABILITY_WEIGHTS[id],
    pass: !!pass, evidence, ...(pass ? {} : { fix }) });
  const first = (pg.paragraphs || [])[0] || '';
  const firstWords = first.split(/\s+/).filter(Boolean).length;
  const topic = (pg.h1?.[0] || pg.title || 'this page').replace(/\s*[|–-].*$/, '').trim();
  add('direct-answer', firstWords >= 20 && firstWords <= 90 && !/^(welcome|in this|today we|hello)/i.test(first),
    first ? `first paragraph ${firstWords} words: "${first.slice(0, 110)}…"` : 'no real first paragraph',
    { problem: 'No direct answer up top', solution: `Open with a 40-60 word answer a model can quote verbatim, e.g.:\n<p>${escapeHtml(topic)} is MANUAL: one-sentence definition. MANUAL: the key fact/number. MANUAL: who it helps and how.</p>`,
      steps: ['Write the answer before any introduction or story.', 'Keep it under the H1, above the fold.', 'Then expand with detail below.'] });
  const qHeadings = (pg.headings || []).filter(h => h.level >= 2 && (QUESTION_RE.test(h.text) || h.text.endsWith('?')));
  add('question-headings', qHeadings.length >= 2,
    `${qHeadings.length} question heading(s)${qHeadings.length ? ': ' + qHeadings.map(h => h.text).slice(0, 3).join(' | ') : ''}`,
    { problem: 'Headings do not match questions people ask AI assistants',
      solution: `Add H2s phrased as real questions, each answered in the next 1-3 sentences:\n<h2>What is ${escapeHtml(topic)}?</h2>\n<h2>How does ${escapeHtml(topic)} work?</h2>\n<h2>How much does ${escapeHtml(topic)} cost?</h2>`,
      steps: ['Pick 3-5 questions from Search Console / People Also Ask.', 'Answer each immediately under its heading.', 'Keep one idea per section.'] });
  const lists = (html.match(/<(ul|ol|table)\b/gi) || []).length;
  add('structured-lists', lists >= 1, `${lists} list/table block(s) in served HTML`,
    { problem: 'No list or table for models to extract',
      solution: 'Turn steps/comparisons into real markup:\n<ol><li>Step one…</li><li>Step two…</li></ol>\n<!-- comparisons: <table> with <th> headers -->',
      steps: ['Find a paragraph that lists steps or options.', 'Rebuild it as <ol>/<ul> or <table>.', 'Keep item text short and factual.'] });
  const definition = new RegExp(`^${topic.split(/\s+/).slice(0, 3).join('\\s+')}[^.]{0,40}\\b(is|are|means|refers to)\\b`, 'i');
  add('definition', definition.test(first) || /\b(is|are) (a|an|the)\b/i.test(first.slice(0, 200)),
    first ? `opening: "${first.slice(0, 90)}…"` : 'no opening paragraph',
    { problem: 'No quotable definition sentence',
      solution: `<p><strong>${escapeHtml(topic)}</strong> is MANUAL: category + what it does + for whom, in one sentence.</p>`,
      steps: ['Write the definition in your own true words.', 'Put it in the first paragraph.', 'Do not keyword-stuff it.'] });
  const stats = (pg.text || '').match(/\b\d[\d,.]*\s*(%|percent|users|customers|days|hours|minutes|seconds|ms|kg|km|million|billion|\$|৳)/gi) || [];
  add('evidence-stats', stats.length >= 2, `${stats.length} concrete number(s): ${stats.slice(0, 5).join(', ') || 'none'}`,
    { problem: 'Few concrete facts/numbers to cite',
      solution: 'MANUAL: add 2-3 true, specific numbers (price, time, size, result) with their source and date. Never invent statistics.',
      steps: ['Find numbers you can prove (your data, a study, a spec).', 'Write each with source + year.', 'Link the source next to the number.'] });
  const ext = (pg.anchors || []).filter(a => /^https?:\/\//i.test(a.href)
    && !a.href.includes('mendserp.local'));
  const ownHost = (() => { try { return new URL(pg.url).host; } catch { return null; } })();
  const citations = ext.filter(a => { try { return new URL(a.href).host !== ownHost; } catch { return false; } });
  add('citations', citations.length >= 1, `${citations.length} external citation link(s)`,
    { problem: 'No external sources cited',
      solution: 'Link the primary source for each claim:\n<p>According to <a href="MANUAL: source URL">MANUAL: source name</a>, MANUAL: fact.</p>',
      steps: ['Use primary sources (docs, studies, official stats).', 'Anchor text = source name, not "click here".', 'Check links still resolve.'] });
  const citeSchema = (pg.schemaTypes || []).filter(t =>
    ['Article', 'BlogPosting', 'FAQPage', 'HowTo', 'Product', 'Organization', 'Person', 'WebPage'].includes(t));
  add('schema', citeSchema.length >= 1, `schema types: ${(pg.schemaTypes || []).join(', ') || 'none'}`,
    { problem: 'No citable structured data (Article/FAQ/HowTo…)',
      solution: `<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"Article","headline":${JSON.stringify(pg.title || 'MANUAL')},"author":{"@type":"Person","name":"MANUAL: real author"},"datePublished":"MANUAL: YYYY-MM-DD"}\n</script>`,
      steps: ['Fill MANUAL fields with true values only.', 'Paste before </head>.', 'Validate in Schema Markup Validator.'] });
  const fresh = pg.dateModified || pg.datePublished;
  const ageDays = fresh ? Math.floor((now - new Date(fresh)) / 86400000) : null;
  add('author-date', !!(pg.author && fresh), `author: ${pg.author || 'missing'}, date: ${fresh || 'missing'}${ageDays != null ? ` (${ageDays}d old)` : ''}`,
    { problem: 'Author/date missing — models cannot judge trust or freshness',
      solution: '<meta name="author" content="MANUAL: real author name">\n<meta property="article:modified_time" content="MANUAL: YYYY-MM-DD">\n<!-- plus a visible byline + updated date on the page -->',
      steps: ['Add a real byline linked to an author/about page.', 'Show published + updated dates visibly.', 'Update the date only when content truly changes.'] });
  const paras = pg.paragraphs || [];
  const longParas = paras.filter(p => p.split(/\s+/).length > 120).length;
  add('chunkability', paras.length >= 3 && longParas === 0,
    `${paras.length} paragraph(s), ${longParas} over 120 words`,
    { problem: 'Content is hard to chunk (too few / too long paragraphs)',
      solution: 'Split walls of text: one idea per paragraph, 40-90 words each, with an H2/H3 every 150-300 words.',
      steps: ['Break paragraphs over ~120 words.', 'Add a descriptive heading per section.', 'Re-run citability.'] });
  add('entity-clarity', !!(pg.title && pg.h1?.length === 1 && pg.description),
    `title: ${pg.title ? 'yes' : 'missing'}, H1 count: ${pg.h1?.length || 0}, description: ${pg.description ? 'yes' : 'missing'}`,
    { problem: 'Page entity is unclear (title/H1/description)',
      solution: `<title>${escapeHtml(topic)} — MANUAL: what it is</title>\n<h1>${escapeHtml(topic)}</h1>\n<meta name="description" content="MANUAL: 50-160 chars, plain summary">`,
      steps: ['One H1 naming the topic exactly.', 'Title and description say the same thing plainly.', 'Re-audit.'] });
  const score = checks.reduce((s, c) => s + (c.pass ? c.weight : 0), 0);
  return { url: pg.url, score, checks };
}
export function analyzeCitability(pages, { htmlByUrl = {}, robotsTxt = null, llmsTxt = null, now = new Date() } = {}) {
  const perPage = pages.map(pg => citabilityPage(pg, { html: htmlByUrl[pg.url] || pg.html || '', robotsTxt, llmsTxt, now }));
  const issues = [];
  for (const p of perPage) for (const c of p.checks) if (!c.pass)
    issues.push(makeIssue(`citability-${c.id}`, c.weight >= 12 ? 'high' : c.weight >= 8 ? 'medium' : 'low',
      p.url, `${c.fix.problem} (citability -${c.weight} pts)`, `${p.url} — ${c.evidence}`,
      'AI assistants cite pages they can extract a direct, sourced answer from. This gap makes extraction harder; fixing it improves readiness, it never guarantees a citation.',
      c.fix.solution, c.fix.steps, 'Re-run: node scripts/intel.mjs citability <site> — this check passes and the page score rises.'));
  if (robotsTxt != null) {
    const parsed = parseRobots(robotsTxt);
    for (const bot of ['oai-searchbot', 'perplexitybot', 'chatgpt-user']) {
      const v = robotsAllows(parsed, 'https://example.com/', bot);
      if (!v.allowed) issues.push(makeIssue('citability-robots-blocked', 'high', 'robots.txt',
        `robots.txt blocks ${bot} (${v.rule}) — AI search cannot fetch your pages to cite them`,
        `robots.txt: ${v.rule} for ${bot}`,
        'Blocking AI-search fetchers removes you from AI answers even if content is perfect. (Blocking ai-training bots like GPTBot is a separate policy choice.)',
        `User-agent: ${bot}\nAllow: /`,
        ['Edit robots.txt.', 'Keep training-bot blocks if that is your policy.', 'Deploy and verify with the ai-bots report.'],
        'ai-bots report shows allowed; fetcher hits appear in logs.'));
    }
  }
  if (llmsTxt != null && !llmsTxt)
    issues.push(makeIssue('citability-llms-missing', 'low', '/llms.txt',
      'No llms.txt to guide AI assistants to your best pages',
      'llms.txt missing (honest note: Google says it does not use llms.txt; some AI tools read it)',
      'A curated llms.txt helps AI tools find your canonical pages; it is a small, optional signal.',
      '# MANUAL: Site name\n> MANUAL: one-line summary\n\n## Key pages\n- [MANUAL: page title](MANUAL: absolute URL): MANUAL: why it matters',
      ['List 5-15 key pages with true titles.', 'Save as /llms.txt.', 'Keep it updated when pages move.'],
      'GET /llms.txt returns 200.'));
  const avg = perPage.length ? Math.round(perPage.reduce((s, p) => s + p.score, 0) / perPage.length) : 0;
  return { kind: 'citability', title: 'AI citability score (#22)', health: avg,
    summary: { pages: perPage.length, citabilityScore: avg,
      bestPage: perPage.length ? Math.max(...perPage.map(p => p.score)) : 0,
      worstPage: perPage.length ? Math.min(...perPage.map(p => p.score)) : 0,
      note: 'readiness checklist — not a citation guarantee' },
    pages: perPage,
    tables: [{ title: 'Citability per page (0-100, weights in docs/LOGS-AI.md)',
      headers: ['Page', 'Score', 'Failed checks'],
      rows: perPage.map(p => [p.url, p.score, p.checks.filter(c => !c.pass).map(c => c.id).join(', ') || 'none']) }],
    issues: sortIssues(issues) };
}

// ------------------------------------------------------- #11 extraction
// Tiny HTML tree parser + CSS-selector subset. Supported: tag, *, .class,
// #id, [attr], [attr=v], [attr*=v], [attr^=v], [attr$=v], descendant,
// child >, comma groups. Anything else is a clear error, never a guess.
const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
export function parseHtmlTree(html) {
  const root = { tag: '#root', attrs: {}, children: [], parent: null, text: '' };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    if (m[5] != null) { cur.children.push({ tag: '#text', text: decode(m[5]), children: [], parent: cur }); continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1] === '/') {
      let n = cur;
      while (n !== root && n.tag !== tag) n = n.parent;
      if (n !== root) cur = n.parent;
      continue;
    }
    const attrs = {};
    for (const a of (m[3] || '').matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
      attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    const node = { tag, attrs, children: [], parent: cur };
    cur.children.push(node);
    if (tag === 'script' || tag === 'style') {
      const close = new RegExp(`</${tag}\\s*>`, 'i');
      const rest = String(html).slice(re.lastIndex);
      const cm = rest.match(close);
      const raw = cm ? rest.slice(0, cm.index) : rest;
      node.children.push({ tag: '#text', text: raw, children: [], parent: node });
      re.lastIndex += cm ? cm.index + cm[0].length : rest.length;
      continue;
    }
    if (!VOID.has(tag) && m[4] !== '/') cur = node;
  }
  return root;
}
export const nodeText = node => node.tag === '#text' ? node.text
  : node.children.map(nodeText).join(' ').replace(/\s+/g, ' ').trim();
function parseCompound(s) {
  const parts = []; let i = 0;
  const tag = s.match(/^(\*|[a-zA-Z][\w-]*)/);
  if (tag) { parts.push({ type: 'tag', value: tag[1].toLowerCase() }); i = tag[1].length; }
  while (i < s.length) {
    const rest = s.slice(i);
    let mm;
    if ((mm = rest.match(/^\.([\w-]+)/))) parts.push({ type: 'class', value: mm[1] });
    else if ((mm = rest.match(/^#([\w-]+)/))) parts.push({ type: 'id', value: mm[1] });
    else if ((mm = rest.match(/^\[([\w-]+)(?:([*^$]?=)(?:"([^"]*)"|'([^']*)'|([^\]]+)))?\]/)))
      parts.push({ type: 'attr', name: mm[1].toLowerCase(), op: mm[2] || null,
        value: mm[3] ?? mm[4] ?? mm[5] ?? null });
    else throw new Error(`Unsupported CSS selector part "${rest}" in "${s}". Supported: tag, *, .class, #id, [attr], [attr=v], [attr*=v], [attr^=v], [attr$=v], descendant, >, comma groups.`);
    i += mm[0].length;
  }
  if (!parts.length) throw new Error(`Empty CSS selector compound "${s}"`);
  return parts;
}
function matchesCompound(node, parts) {
  if (node.tag === '#text' || node.tag === '#root') return false;
  return parts.every(p => {
    if (p.type === 'tag') return p.value === '*' || node.tag === p.value;
    if (p.type === 'class') return (node.attrs.class || '').split(/\s+/).includes(p.value);
    if (p.type === 'id') return node.attrs.id === p.value;
    const v = node.attrs[p.name];
    if (v == null) return false;
    if (!p.op) return true;
    if (p.op === '=') return v === p.value;
    if (p.op === '*=') return v.includes(p.value);
    if (p.op === '^=') return v.startsWith(p.value);
    if (p.op === '$=') return v.endsWith(p.value);
    return false;
  });
}
export function querySelectorAll(root, selector) {
  const groups = String(selector).split(',').map(g => g.trim()).filter(Boolean);
  if (!groups.length) throw new Error('Empty CSS selector');
  const all = [];
  (function walk(n) { for (const c of n.children) { if (c.tag !== '#text') all.push(c); walk(c); } })(root);
  const found = new Set();
  for (const group of groups) {
    // Split into compounds with combinators, respecting [..] brackets.
    const tokens = []; let buf = '', depth = 0;
    for (const ch of group) {
      if (ch === '[') depth++; if (ch === ']') depth--;
      if (depth === 0 && (ch === '>' || /\s/.test(ch))) {
        if (buf) tokens.push(buf); buf = '';
        if (ch === '>') tokens.push('>');
      } else buf += ch;
    }
    if (buf) tokens.push(buf);
    const steps = [];
    let combinator = 'descendant';
    for (const t of tokens) {
      if (t === '>') { combinator = 'child'; continue; }
      steps.push({ parts: parseCompound(t), combinator }); combinator = 'descendant';
    }
    for (const node of all) {
      let cur = node, ok = true;
      for (let s = steps.length - 1; s >= 0; s--) {
        if (s === steps.length - 1) {
          if (!matchesCompound(cur, steps[s].parts)) { ok = false; break; }
        } else if (steps[s + 1].combinator === 'child') {
          cur = cur.parent;
          if (!cur || !matchesCompound(cur, steps[s].parts)) { ok = false; break; }
        } else {
          let anc = cur.parent, hit = null;
          while (anc && anc.tag !== '#root') {
            if (matchesCompound(anc, steps[s].parts)) { hit = anc; break; }
            anc = anc.parent;
          }
          if (!hit) { ok = false; break; }
          cur = hit;
        }
      }
      if (ok) found.add(node);
    }
  }
  return all.filter(n => found.has(n));
}
// Rules: [{name, type:'css', selector, attr?('text' default|'html'|attr name), all?}
//         {name, type:'regex', pattern, flags?, group?, all?}]
export function validateExtractRules(rules) {
  if (!Array.isArray(rules) || !rules.length) throw new Error('Extraction needs at least one rule: --rule name=css:h1 or --rules rules.json');
  for (const r of rules) {
    if (!r.name || !/^[\w-]+$/.test(r.name)) throw new Error(`Rule name must be word characters/dashes, got: ${r.name}`);
    if (r.type === 'css') { if (!r.selector) throw new Error(`Rule ${r.name}: css rule needs selector`); querySelectorAll(parseHtmlTree('<p>x</p>'), r.selector); }
    else if (r.type === 'regex') {
      if (!r.pattern || r.pattern.length > 500) throw new Error(`Rule ${r.name}: regex pattern required (max 500 chars)`);
      try { new RegExp(r.pattern, (r.flags || '').replace(/[^gimsuy]/g, '')); }
      catch (e) { throw new Error(`Rule ${r.name}: invalid regex — ${e.message}`); }
    } else throw new Error(`Rule ${r.name}: type must be css or regex`);
  }
  return rules;
}
export function parseRuleFlag(spec) {
  // name=css:selector[@attr]  |  name=regex:/pattern/flags
  const eq = spec.indexOf('=');
  if (eq < 1) throw new Error(`--rule must look like name=css:h1 or name=regex:/price (\\d+)/, got: ${spec}`);
  const name = spec.slice(0, eq), rest = spec.slice(eq + 1);
  if (rest.startsWith('css:')) {
    let selector = rest.slice(4), attr = 'text';
    const at = selector.lastIndexOf('@');
    if (at > 0 && /^[\w-]+$/.test(selector.slice(at + 1))) { attr = selector.slice(at + 1); selector = selector.slice(0, at); }
    return { name, type: 'css', selector, attr, all: true };
  }
  if (rest.startsWith('regex:')) {
    const body = rest.slice(6);
    const m = body.match(/^\/(.*)\/([gimsuy]*)$/s);
    return { name, type: 'regex', pattern: m ? m[1] : body, flags: m ? m[2] : '', all: true };
  }
  throw new Error(`--rule ${name}: type must be css: or regex:`);
}
export function extractCustom(pages, rules) {
  validateExtractRules(rules);
  const rows = [], issues = [];
  for (const pg of pages) {
    const html = pg.html || '';
    const tree = parseHtmlTree(html);
    const row = { page: pg.url };
    for (const r of rules) {
      let values = [];
      if (r.type === 'css') {
        values = querySelectorAll(tree, r.selector).map(n =>
          !r.attr || r.attr === 'text' ? nodeText(n)
            : r.attr === 'html' ? n.children.map(c => c.tag === '#text' ? c.text : `<${c.tag}>${nodeText(c)}</${c.tag}>`).join('')
            : (n.attrs[r.attr.toLowerCase()] ?? ''));
      } else {
        const flags = [...new Set(((r.flags || '') + 'g').split(''))].join('');
        const re = new RegExp(r.pattern, flags);
        for (const m of html.slice(0, 2 * 1024 * 1024).matchAll(re)) {
          values.push(m.groups && Object.keys(m.groups).length
            ? Object.values(m.groups).filter(v => v != null).join(' | ')
            : (m[r.group ?? 1] ?? m[0]));
          if (values.length >= 1000) break;
        }
      }
      row[r.name] = r.all === false ? (values[0] ?? '') : values;
      if (!values.length)
        issues.push(makeIssue('extract-no-match', 'low', pg.url,
          `Rule "${r.name}" matched nothing on ${pg.url}`,
          `${r.type}: ${r.selector || r.pattern}`,
          'An empty extraction usually means the markup changed or the selector is wrong — silent empties corrupt downstream data.',
          r.type === 'css' ? `Check the selector in devtools: document.querySelectorAll(${JSON.stringify(r.selector)})`
            : `Test the pattern against view-source; remember served HTML may differ from rendered DOM (see --render).`,
          ['Open the page source.', 'Adjust the rule.', 'Re-run extraction.'],
          `Rule "${r.name}" returns values for ${pg.url}.`));
    }
    rows.push(row);
  }
  const filled = rows.reduce((s, r) => s + rules.filter(rule =>
    Array.isArray(r[rule.name]) ? r[rule.name].length : r[rule.name] !== '').length, 0);
  const cells = Math.max(rows.length * rules.length, 1);
  return { kind: 'extract', title: 'Custom extraction (#11)',
    health: Math.round(100 * filled / cells),
    summary: { pages: rows.length, rules: rules.length, filledCells: filled, cells,
      fillPct: Math.round(100 * filled / cells) },
    rules, rows,
    tables: [{ title: 'Extracted values (first value per rule; JSON/CSV have all)',
      headers: ['Page', ...rules.map(r => r.name)],
      rows: rows.map(r => [r.page, ...rules.map(rule =>
        (Array.isArray(r[rule.name]) ? r[rule.name].join(' | ') : r[rule.name]).slice(0, 120))]) }],
    issues: sortIssues(issues) };
}
export function extractionCsv(result) {
  const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['page', ...result.rules.map(r => r.name)];
  return [head.map(cell).join(','),
    ...result.rows.map(r => head.map(k => cell(Array.isArray(r[k]) ? r[k].join(' | ') : r[k])).join(','))].join('\n') + '\n';
}

// ------------------------------------------------------------ #12 CWV lab
export const CWV_THRESHOLDS = { lcpMs: [2500, 4000], cls: [0.1, 0.25], tbtMs: [200, 600] };
export function rateMetric(name, value) {
  if (value == null || !Number.isFinite(value)) return 'unmeasured';
  const [good, poor] = CWV_THRESHOLDS[name];
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor';
}
function metricScore(name, value) {
  if (value == null || !Number.isFinite(value)) return null;
  const [good, poor] = CWV_THRESHOLDS[name];
  if (value <= good) return Math.round(90 + 10 * (1 - value / good));
  if (value >= poor * 2) return 0;
  return Math.round(90 * (1 - (value - good) / (poor * 2 - good)));
}
export function scoreCwv({ lcpMs = null, cls = null, tbtMs = null } = {}) {
  const parts = [['lcpMs', lcpMs, 0.45], ['cls', cls, 0.3], ['tbtMs', tbtMs, 0.25]]
    .map(([name, value, w]) => ({ name, value, weight: w,
      rating: rateMetric(name, value), score: metricScore(name, value) }));
  const measured = parts.filter(p => p.score != null);
  const score = measured.length
    ? Math.round(measured.reduce((s, p) => s + p.score * p.weight, 0)
      / measured.reduce((s, p) => s + p.weight, 0)) : null;
  return { score, metrics: Object.fromEntries(parts.map(p => [p.name, p])) };
}
const fmtMs = v => v == null ? 'unmeasured' : `${Math.round(v)} ms`;
export function analyzeAssets({ html = '', resources = [], pageUrl = '/' } = {}) {
  const issues = [];
  const p = html ? parseHtml(html) : null;
  const totalBytes = resources.reduce((s, r) => s + (r.transferBytes || r.encodedBytes || 0), 0);
  const byType = {};
  for (const r of resources) {
    const t = (r.type || 'other').toLowerCase();
    byType[t] = byType[t] || { count: 0, bytes: 0 };
    byType[t].count++; byType[t].bytes += r.transferBytes || r.encodedBytes || 0;
  }
  const textAssets = resources.filter(r => /script|stylesheet|document|font/.test(r.type || '')
    || /\.(js|css|html?)(\?|$)/i.test(r.url || ''));
  const uncompressed = textAssets.filter(r => r.headers && !/gzip|br|deflate|zstd/i.test(r.headers['content-encoding'] || '')
    && (r.transferBytes || 0) > 10240);
  const weakCache = resources.filter(r => /\.(js|css|png|jpe?g|webp|avif|svg|woff2?)(\?|$)/i.test(r.url || '')
    && r.headers && !/max-age=(?:[3-9]\d{6,}|\d{8,})/.test(r.headers['cache-control'] || '')
    && !/immutable/.test(r.headers['cache-control'] || ''));
  const bigImages = resources.filter(r => (/image/.test(r.type || '') || /\.(png|jpe?g|webp|avif|gif)(\?|$)/i.test(r.url || ''))
    && (r.transferBytes || 0) > 200 * 1024);
  const legacyImages = resources.filter(r => /\.(png|jpe?g|gif)(\?|$)/i.test(r.url || ''));
  if (uncompressed.length)
    issues.push(makeIssue('asset-no-compression', 'high', pageUrl,
      `${uncompressed.length} text asset(s) served without gzip/brotli compression`,
      uncompressed.slice(0, 5).map(r => `${r.url} (${Math.round((r.transferBytes || 0) / 1024)} KB, no content-encoding)`).join('; '),
      'Uncompressed JS/CSS/HTML is typically 3-5x larger on the wire — slower LCP, especially on mobile.',
      'Enable brotli (preferred) or gzip. Nginx:\nbrotli on; brotli_types text/css application/javascript application/json image/svg+xml;\n# or: gzip on; gzip_types text/css application/javascript application/json image/svg+xml;',
      ['Enable compression at server/CDN.', 'Verify: curl -sI -H "Accept-Encoding: br" <asset-url> shows content-encoding: br.', 'Re-run cwv.'],
      'Text assets carry content-encoding: br or gzip.'));
  if (weakCache.length)
    issues.push(makeIssue('asset-weak-cache', 'medium', pageUrl,
      `${weakCache.length} static asset(s) have weak/no long-term cache headers`,
      weakCache.slice(0, 5).map(r => `${r.url} cache-control: ${r.headers?.['cache-control'] || '(none)'}`).join('; '),
      'Repeat visits and crawlers re-download assets that never change, wasting bandwidth and time.',
      'Fingerprint file names (app.a1b2c3.js) and serve:\nCache-Control: public, max-age=31536000, immutable\nHTML itself: Cache-Control: no-cache (so deploys show immediately).',
      ['Turn on hashed asset names in your bundler/framework.', 'Set the header above for static assets only.', 'Verify with curl -sI.'],
      'Static assets show max-age=31536000, immutable.'));
  if (bigImages.length)
    issues.push(makeIssue('asset-big-image', 'high', pageUrl,
      `${bigImages.length} image(s) over 200 KB on the wire`,
      bigImages.slice(0, 5).map(r => `${r.url} (${Math.round(r.transferBytes / 1024)} KB)`).join('; '),
      'Oversized images are the most common LCP killer on content pages.',
      'Resize to displayed size, convert to WebP/AVIF, add srcset/sizes, compress to quality ~75-82. Hero/LCP image: fetchpriority="high" and never loading="lazy".',
      ['Resize + convert the listed images.', 'Add width/height to prevent CLS.', 'Re-run cwv and compare LCP.'],
      'No image over 200 KB; LCP improves in lab runs.'));
  if (legacyImages.length && !resources.some(r => /\.(webp|avif)(\?|$)/i.test(r.url || '')))
    issues.push(makeIssue('asset-legacy-image-format', 'low', pageUrl,
      `${legacyImages.length} image(s) in legacy PNG/JPEG/GIF, none in WebP/AVIF`,
      legacyImages.slice(0, 5).map(r => r.url).join('; '),
      'WebP/AVIF are typically 25-50% smaller at the same quality.',
      '<picture><source type="image/webp" srcset="hero.webp"><img src="hero.jpg" width="1200" height="630" alt="MANUAL: describe the image"></picture>',
      ['Convert images (framework image component or CDN auto-format).', 'Keep a JPEG fallback in <picture>.', 'Re-run cwv.'],
      'Modern formats served to supporting browsers.'));
  if (p?.renderBlocking)
    issues.push(makeIssue('asset-render-blocking', 'medium', pageUrl,
      `${p.renderBlocking} render-blocking script(s) in <head> (no async/defer/module)`,
      `${pageUrl} head scripts without async/defer: ${p.renderBlocking}`,
      'Blocking scripts delay first paint and inflate Total Blocking Time.',
      '<script src="/app.js" defer></script>\n<!-- analytics/ads: async; your own bundles: defer or type="module" -->',
      ['Add defer/async where order allows.', 'Move non-critical scripts to end of body.', 'Re-run cwv.'],
      'Render-blocking count 0; TBT falls.'));
  if (totalBytes > 3 * 1024 * 1024)
    issues.push(makeIssue('asset-page-weight', 'medium', pageUrl,
      `Page weight ${round1(totalBytes / 1048576)} MB across ${resources.length} requests`,
      `by type: ${Object.entries(byType).map(([t, v]) => `${t} ${v.count}x/${Math.round(v.bytes / 1024)}KB`).join(', ')}`,
      'Heavy pages load slowly on real mobile networks; field CWV suffers first.',
      'Budget: HTML+CSS+JS under ~500 KB compressed, images lazy below the fold, remove unused JS/CSS.',
      ['Sort resources by size in the table.', 'Cut/defer the top offenders.', 'Re-run cwv.'],
      'Total transfer under ~1.5 MB for a content page.'));
  return { totalBytes, requests: resources.length, byType,
    uncompressed: uncompressed.length, weakCache: weakCache.length,
    bigImages: bigImages.length, issues };
}
export function buildCwvResult({ url, lab = null, assets = null, psi = null, chromeError = null } = {}) {
  const issues = [...(assets?.issues || [])];
  const scored = lab ? scoreCwv(lab) : { score: null, metrics: {} };
  if (lab) {
    const advice = {
      lcpMs: ['Largest Contentful Paint is slow in the lab',
        'LCP is when the main content appears; slow LCP is the top field-CWV failure.',
        `Preload the LCP element${lab.lcpElement ? ` (${lab.lcpElement})` : ''}: <link rel="preload" as="image" href="MANUAL: hero image URL" fetchpriority="high">, compress/resize it, cut render-blocking CSS/JS, and serve HTML fast (cache/CDN).`,
        ['Identify the LCP element in the table.', 'Preload + compress it; remove lazy-loading from it.', 'Re-run 3 lab runs and compare medians.']],
      cls: ['Layout shifts move content while it loads (CLS)',
        'Shifting content causes mis-taps and is a field-CWV metric.',
        'Reserve space: width/height (or aspect-ratio) on every image/video/embed, font-display: swap with size-adjust fallback, never inject banners above content.',
        ['Add dimensions to media.', 'Reserve slots for ads/embeds.', 'Re-run cwv.']],
      tbtMs: ['Main thread is blocked by long JavaScript tasks (TBT lab proxy)',
        'TBT is the lab proxy for responsiveness (field metric is INP). Long tasks freeze taps and typing.',
        'Split bundles, defer non-critical JS, break long tasks with scheduler.yield()/setTimeout chunks, remove heavy third-party scripts.',
        ['Profile the biggest scripts in the asset table.', 'Defer/remove what the first screen does not need.', 'Re-run cwv.']],
    };
    for (const [name, m] of Object.entries(scored.metrics)) {
      if (m.rating === 'good' || m.rating === 'unmeasured') continue;
      const [problem, why, solution, steps] = advice[name];
      issues.push(makeIssue(`cwv-${name}`, m.rating === 'poor' ? 'high' : 'medium', url,
        `${problem}: ${name === 'cls' ? m.value : fmtMs(m.value)} (${m.rating}, lab)`,
        `lab ${name}=${name === 'cls' ? m.value : fmtMs(m.value)}; good is <= ${name === 'cls' ? '0.1' : fmtMs(CWV_THRESHOLDS[name][0])}`,
        why, solution, steps,
        'Re-run: node scripts/intel.mjs cwv <url> — metric reaches good in repeated lab runs; confirm with field data (PSI) before claiming real-user improvement.'));
    }
  }
  if (chromeError)
    issues.push(makeIssue('cwv-no-chrome', 'medium', url,
      'Lab CWV was not measured (no usable Chrome/Chromium)',
      chromeError,
      'Without a browser Mendserp can still analyze assets, but LCP/CLS/TBT need a real render.',
      CHROME_INSTRUCTIONS,
      ['Install Chrome/Chromium or pass --chrome /path/to/chrome.', 'Re-run cwv.'],
      'Lab metrics appear in the report.'));
  if (psi && !psi.field)
    issues.push(makeIssue('cwv-no-field-data', 'low', url,
      'No CrUX field data for this URL/origin yet',
      psi.note || 'PageSpeed Insights returned lab data only',
      'Field data (real Chrome users, 28 days) is what ranking uses; lab is a diagnostic, not the verdict.',
      'Keep traffic flowing and re-check PSI in a few weeks; use lab runs to guide fixes meanwhile.',
      ['Fix lab issues.', 'Re-check PSI monthly.'],
      'FIELD rows appear in the cwv report.'));
  const health = scored.score ?? (assets ? Math.max(0, 100 - issues.length * 15) : 0);
  return { kind: 'cwv', title: 'Core Web Vitals lab (#12)', health,
    summary: { url, labScore: scored.score ?? 'unmeasured',
      lcp: lab ? fmtMs(lab.lcpMs) : 'unmeasured', cls: lab?.cls ?? 'unmeasured',
      tbt: lab ? fmtMs(lab.tbtMs) : 'unmeasured',
      fcp: lab ? fmtMs(lab.fcpMs) : 'unmeasured',
      requests: assets?.requests ?? '—',
      transferKB: assets ? Math.round(assets.totalBytes / 1024) : '—',
      fieldData: psi ? (psi.field ? 'yes (CrUX, via your PSI key)' : 'none yet') : 'not requested (BYOK: --psi)' },
    lab, scored, assets: assets ? { ...assets, issues: undefined } : null, psi,
    tables: [
      { title: 'LAB metrics (single headless-Chrome run on this machine — diagnostic, not field data)',
        headers: ['Metric', 'Value', 'Rating', 'Good is'],
        rows: lab ? [['LCP', fmtMs(lab.lcpMs), scored.metrics.lcpMs.rating, '<= 2500 ms'],
          ['CLS', lab.cls ?? 'unmeasured', scored.metrics.cls.rating, '<= 0.1'],
          ['TBT (lab proxy for INP)', fmtMs(lab.tbtMs), scored.metrics.tbtMs.rating, '<= 200 ms'],
          ['FCP', fmtMs(lab.fcpMs), 'info', '—'],
          ['LCP element', lab.lcpElement || '—', 'info', '—']]
          : [['LCP/CLS/TBT', 'unmeasured', chromeError || 'no Chrome', '—']] },
      ...(psi ? [{ title: 'FIELD data (CrUX real users via PageSpeed Insights, your key) + PSI lab',
        headers: ['Source', 'LCP', 'CLS', 'INP / TBT', 'Note'],
        rows: [
          ['FIELD (28-day real users)', psi.field ? fmtMs(psi.field.lcpMs) : 'no data',
            psi.field?.cls ?? 'no data', psi.field ? fmtMs(psi.field.inpMs) : 'no data',
            psi.field?.scope || ''],
          ['PSI LAB (Lighthouse)', psi.lab ? fmtMs(psi.lab.lcpMs) : '—', psi.lab?.cls ?? '—',
            psi.lab ? fmtMs(psi.lab.tbtMs) : '—', `performance score ${psi.lab?.performanceScore ?? '—'}`],
        ] }] : []),
      ...(assets ? [{ title: 'Assets by type', headers: ['Type', 'Requests', 'Transfer KB'],
        rows: Object.entries(assets.byType).map(([t, v]) => [t, v.count, Math.round(v.bytes / 1024)]) }] : []),
    ],
    issues: sortIssues(issues) };
}
// PageSpeed Insights (BYOK): field = CrUX loadingExperience; lab =
// Lighthouse. The key goes only to googleapis.com and is never stored,
// printed, or put in the report.
export function parsePsiResponse(json) {
  const fieldOf = exp => {
    const m = exp?.metrics; if (!m) return null;
    const get = k => m[k]?.percentile ?? null;
    const lcp = get('LARGEST_CONTENTFUL_PAINT_MS');
    if (lcp == null) return null;
    return { lcpMs: lcp, cls: get('CUMULATIVE_LAYOUT_SHIFT_SCORE') != null
        ? get('CUMULATIVE_LAYOUT_SHIFT_SCORE') / 100 : null,
      inpMs: get('INTERACTION_TO_NEXT_PAINT'), fcpMs: get('FIRST_CONTENTFUL_PAINT_MS'),
      scope: exp.id || '' };
  };
  const audits = json?.lighthouseResult?.audits || {};
  const lab = audits['largest-contentful-paint'] ? {
    lcpMs: audits['largest-contentful-paint'].numericValue ?? null,
    cls: audits['cumulative-layout-shift']?.numericValue ?? null,
    tbtMs: audits['total-blocking-time']?.numericValue ?? null,
    performanceScore: json.lighthouseResult.categories?.performance?.score != null
      ? Math.round(json.lighthouseResult.categories.performance.score * 100) : null,
  } : null;
  const field = fieldOf(json?.loadingExperience) || fieldOf(json?.originLoadingExperience);
  return { field, lab, note: field ? null
    : 'PSI returned no CrUX field data for this URL/origin (not enough real-user traffic yet); lab data only.' };
}
export async function fetchPsi(url, { apiKey = null, strategy = 'mobile', fetchImpl = globalThis.fetch } = {}) {
  if (!apiKey) throw new Error('PSI needs YOUR PageSpeed Insights API key (BYOK): set MENDSERP_PSI_KEY or pass --psi-key. Mendserp ships no key and never stores yours. Get one free: https://developers.google.com/speed/docs/insights/v5/get-started');
  const endpoint = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url='
    + encodeURIComponent(url) + `&strategy=${strategy === 'desktop' ? 'desktop' : 'mobile'}`
    + '&category=performance&key=' + encodeURIComponent(apiKey);
  const res = await fetchImpl(endpoint);
  if (!res.ok) throw new Error(`PageSpeed Insights HTTP ${res.status} (check the key/quota; key not shown)`);
  return parsePsiResponse(await res.json());
}
// --- own Chrome lab: CDP over a minimal WebSocket client (zero deps) ---
export const CWV_INJECT = `(() => { const c = window.__mendserpCwv = { lcpMs: null, lcpElement: null, cls: 0, longTasks: [], fcpMs: null };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) { c.lcpMs = e.startTime;
    const el = e.element; c.lcpElement = el ? (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.currentSrc || el.src ? ' ' + (el.currentSrc || el.src) : '')) : (e.url || null); } })
    .observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) c.cls += e.value; })
    .observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) c.longTasks.push({ start: e.startTime, duration: e.duration }); })
    .observe({ type: 'longtask', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') c.fcpMs = e.startTime; })
    .observe({ type: 'paint', buffered: true }); } catch (e) {}
})();`;
export const CWV_COLLECT = `(() => { const c = window.__mendserpCwv || {};
  const nav = performance.getEntriesByType('navigation')[0] || {};
  return { lcpMs: c.lcpMs ?? null, lcpElement: c.lcpElement ?? null,
    cls: Math.round((c.cls || 0) * 1000) / 1000, fcpMs: c.fcpMs ?? null,
    longTasks: c.longTasks || [], domContentLoadedMs: nav.domContentLoadedEventEnd || null,
    loadMs: nav.loadEventEnd || null,
    resources: performance.getEntriesByType('resource').map(r => ({ url: r.name,
      type: r.initiatorType, transferBytes: r.transferSize || 0,
      encodedBytes: r.encodedBodySize || 0, decodedBytes: r.decodedBodySize || 0,
      durationMs: Math.round(r.duration) })) }; })()`;
export function tbtFromLongTasks(longTasks = [], fcpMs = null) {
  return Math.round(longTasks.filter(t => fcpMs == null || t.start >= fcpMs)
    .reduce((s, t) => s + Math.max(0, t.duration - 50), 0));
}
function wsConnect(wsUrl) {
  return new Promise((resolveP, rejectP) => {
    const u = new URL(wsUrl);
    const key = randomBytes(16).toString('base64');
    const socket = net.connect(+u.port, u.hostname);
    let buf = Buffer.alloc(0), handshaken = false;
    const listeners = [];
    const api = {
      onMessage: fn => listeners.push(fn),
      send: text => {
        const payload = Buffer.from(text);
        const mask = randomBytes(4);
        const head = payload.length < 126 ? Buffer.from([0x81, 0x80 | payload.length])
          : payload.length < 65536 ? Buffer.from([0x81, 0xfe, payload.length >> 8, payload.length & 255])
          : (() => { const h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0xff;
              h.writeBigUInt64BE(BigInt(payload.length), 2); return h; })();
        const masked = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
        socket.write(Buffer.concat([head, mask, masked]));
      },
      close: () => { try { socket.destroy(); } catch { /* gone */ } },
    };
    socket.on('error', e => { if (!handshaken) rejectP(e); });
    socket.on('connect', () => socket.write(
      `GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    let fragments = [];
    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (!handshaken) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx < 0) return;
        const head = buf.slice(0, idx).toString();
        if (!/ 101 /.test(head)) return rejectP(new Error(`CDP WebSocket handshake failed: ${head.split('\r\n')[0]}`));
        const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        if (!head.includes(accept)) return rejectP(new Error('CDP WebSocket accept key mismatch'));
        handshaken = true; buf = buf.slice(idx + 4); resolveP(api);
      }
      for (;;) {
        if (buf.length < 2) return;
        const fin = buf[0] & 0x80, opcode = buf[0] & 0x0f;
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) return;
        const payload = buf.slice(off, off + len); buf = buf.slice(off + len);
        if (opcode === 9) { // ping -> pong (masked, empty)
          const mask = randomBytes(4);
          socket.write(Buffer.concat([Buffer.from([0x8a, 0x80]), mask])); continue;
        }
        if (opcode === 8) continue;
        fragments.push(payload);
        if (fin) {
          const text = Buffer.concat(fragments).toString('utf8'); fragments = [];
          for (const fn of listeners) fn(text);
        }
      }
    });
  });
}
export async function measureCwvChrome(target, { chromePath = null, timeoutMs = 45000,
  settleMs = 3000, cpuThrottle = 4 } = {}) {
  const chrome = findChrome({ explicit: chromePath });
  if (!chrome) return { available: false, error: 'no Chrome/Chromium found', instructions: CHROME_INSTRUCTIONS };
  let url;
  if (/^https?:\/\//.test(target)) url = target;
  else if (/^file:\/\//.test(target)) url = target;
  else if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return { available: false, error: `Refusing non-http(s) target: ${target}` };
  else url = pathToFileURL(resolve(target)).href;
  const profile = await mkdtemp(join(tmpdir(), 'mendserp-cwv-'));
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    ...((typeof process.getuid === 'function' && process.getuid() === 0)
      || process.env.MENDSERP_CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  const deadline = Date.now() + timeoutMs;
  let stderrTail = '';
  proc.stderr.on('data', d => { stderrTail = (stderrTail + d).slice(-600); });
  let exited = null;
  proc.on('exit', code => { exited = code; });
  try {
    let port = null;
    while (Date.now() < deadline && !port && exited == null) {
      try { port = +(await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
      catch { await new Promise(r => setTimeout(r, 150)); }
    }
    if (!port) throw new Error(`Chrome did not open a DevTools port${exited != null ? ` (exited ${exited})` : ''}${stderrTail.trim() ? `: ${stderrTail.trim().split('\n').pop().slice(0, 200)}` : ''}`);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!page) throw new Error('Chrome exposed no page target');
    const ws = await wsConnect(page.webSocketDebuggerUrl);
    let nextId = 1;
    const pending = new Map(), events = [];
    ws.onMessage(text => {
      let msg; try { msg = JSON.parse(text); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const { resolveP, rejectP } = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) rejectP(new Error(msg.error.message)); else resolveP(msg.result);
      } else if (msg.method) events.push(msg);
    });
    const call = (method, params = {}) => new Promise((resolveP, rejectP) => {
      const id = nextId++;
      const timer = setTimeout(() => { if (pending.delete(id)) rejectP(new Error(`CDP ${method} timed out`)); },
        Math.max(1000, deadline - Date.now()));
      pending.set(id, { resolveP: v => { clearTimeout(timer); resolveP(v); },
        rejectP: e => { clearTimeout(timer); rejectP(e); } });
      ws.send(JSON.stringify({ id, method, params }));
    });
    await call('Page.enable'); await call('Network.enable'); await call('Runtime.enable');
    if (cpuThrottle > 1) await call('Emulation.setCPUThrottlingRate', { rate: cpuThrottle }).catch(() => {});
    await call('Page.addScriptToEvaluateOnNewDocument', { source: CWV_INJECT });
    await call('Page.navigate', { url });
    // Wait for load (or deadline), then settle so LCP/CLS/longtasks land.
    while (Date.now() < deadline && !events.some(e => e.method === 'Page.loadEventFired'))
      await new Promise(r => setTimeout(r, 200));
    await new Promise(r => setTimeout(r, settleMs));
    const evaluated = await call('Runtime.evaluate',
      { expression: CWV_COLLECT, returnByValue: true });
    const collected = evaluated?.result?.value;
    if (!collected) throw new Error('CWV collection returned nothing (page may have blocked script evaluation)');
    const headersByUrl = new Map(), encodedById = new Map();
    for (const e of events) {
      if (e.method === 'Network.responseReceived')
        headersByUrl.set(e.params.response.url, {
          status: e.params.response.status, type: (e.params.type || '').toLowerCase(),
          headers: Object.fromEntries(Object.entries(e.params.response.headers || {})
            .map(([k, v]) => [k.toLowerCase(), v])) });
      if (e.method === 'Network.loadingFinished')
        encodedById.set(e.params.requestId, e.params.encodedDataLength);
    }
    const resources = (collected.resources || []).map(r => ({
      ...r, ...(headersByUrl.get(r.url) || {}),
      type: headersByUrl.get(r.url)?.type || r.type }));
    const htmlRes = await call('Runtime.evaluate',
      { expression: 'document.documentElement.outerHTML', returnByValue: true }).catch(() => null);
    ws.close();
    return { available: true, chrome, url,
      lab: { lcpMs: collected.lcpMs != null ? Math.round(collected.lcpMs) : null,
        lcpElement: collected.lcpElement, cls: collected.cls, fcpMs: collected.fcpMs != null ? Math.round(collected.fcpMs) : null,
        tbtMs: tbtFromLongTasks(collected.longTasks, collected.fcpMs),
        longTaskCount: (collected.longTasks || []).length,
        domContentLoadedMs: collected.domContentLoadedMs, loadMs: collected.loadMs,
        cpuThrottle, label: `LAB single run, headless Chrome, ${cpuThrottle}x CPU throttle` },
      resources, html: htmlRes?.result?.value || '' };
  } catch (e) {
    return { available: false, chrome, error: `Chrome lab failed: ${e.message}`,
      instructions: 'Check Chrome runs headless here (containers may need MENDSERP_CHROME_NO_SANDBOX=1), then re-run cwv.' };
  } finally {
    try { proc.kill('SIGKILL'); } catch { /* gone */ }
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

// --------------------------------------------------------- #17 monitoring
export const redactSecret = s => String(s ?? '')
  .replace(/(token|key|secret|password|chat_id)=[^&\s"']+/gi, '$1=REDACTED')
  .replace(/bot\d{6,}:[A-Za-z0-9_-]{20,}/g, 'botREDACTED')
  .replace(/(https?:\/\/[^/\s"']+)\/\S{24,}/g, '$1/REDACTED');
// Drift evaluation over two audit JSONs (clean --ci or full --json).
// Alert when: score drop >= maxDrop, score < failUnder, new critical, or
// regressions >= maxRegressions. Pure; sending is a separate step.
export function evaluateMonitor(baseline, current, { maxDrop = 5, failUnder = null, maxRegressions = 1 } = {}) {
  const pagesOf = r => r?.pages || (r?.checks ? [{ url: r.target || '/', checks: r.checks }] : []);
  const key = (page, id) => `${page}::${id}`;
  const before = new Map(), after = new Map();
  for (const p of pagesOf(baseline)) for (const c of p.checks || [])
    before.set(key(p.url || p.page || '/', c.id), c);
  for (const p of pagesOf(current)) for (const c of p.checks || [])
    after.set(key(p.url || p.page || '/', c.id), c);
  const regressions = [], fixed = [];
  for (const [k, c] of after) {
    const b = before.get(k);
    if (b?.pass && !c.pass) regressions.push({ page: k.split('::')[0], check: c.id,
      severity: c.severity || 'medium', observed: c.evidence || c.proof?.observed || '' });
    if (b && !b.pass && c.pass) fixed.push({ page: k.split('::')[0], check: c.id });
  }
  const newCritical = regressions.filter(r => r.severity === 'critical');
  const scoreBefore = baseline?.score ?? null, scoreAfter = current?.score ?? null;
  const drop = scoreBefore != null && scoreAfter != null ? scoreBefore - scoreAfter : null;
  const reasons = [];
  if (drop != null && drop >= maxDrop) reasons.push(`score dropped ${drop} points (${scoreBefore} -> ${scoreAfter})`);
  if (failUnder != null && scoreAfter != null && scoreAfter < failUnder)
    reasons.push(`score ${scoreAfter} is below fail-under ${failUnder}`);
  if (newCritical.length) reasons.push(`${newCritical.length} new critical check(s): ${newCritical.map(r => r.check).join(', ')}`);
  if (regressions.length >= maxRegressions && regressions.length)
    reasons.push(`${regressions.length} check regression(s): ${regressions.slice(0, 5).map(r => `${r.page} ${r.check}`).join('; ')}`);
  const alert = reasons.length > 0;
  const title = alert ? `Mendserp alert: SEO drift detected (${scoreBefore ?? '?'} -> ${scoreAfter ?? '?'})`
    : `Mendserp OK: no SEO drift (${scoreBefore ?? '?'} -> ${scoreAfter ?? '?'})`;
  const text = [title, ...reasons.map(r => `- ${r}`),
    fixed.length ? `Fixed since baseline: ${fixed.map(f => `${f.page} ${f.check}`).join('; ')}` : '',
    'A checklist result, not a ranking guarantee.'].filter(Boolean).join('\n');
  const issues = regressions.map(r => makeIssue(`monitor-regression-${r.check}`,
    r.severity === 'critical' ? 'critical' : 'high', r.page,
    `Check "${r.check}" regressed pass -> fail on ${r.page}`,
    r.observed || `${r.page} ${r.check}: pass -> fail`,
    'A deploy or content change broke something that was previously fine.',
    'Open the full audit report for this check: Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify, apply the exact fix, re-audit.',
    ['Run the audit on the current site.', `Fix "${r.check}" on ${r.page}.`, 'Re-run monitor against the same baseline.'],
    'Monitor reports no regression for this check.'));
  if (!alert && !issues.length)
    issues.push(makeIssue('monitor-ok', 'low', 'monitoring',
      'No drift beyond thresholds — nothing to fix',
      `score ${scoreBefore ?? '?'} -> ${scoreAfter ?? '?'}, regressions ${regressions.length}, fixed ${fixed.length}`,
      'Monitoring only helps if alerts stay rare and meaningful.',
      'Keep the schedule; update the baseline only after an intentional, reviewed change.',
      ['Keep cron/CI running.', 'Refresh baseline deliberately, in a commit.'],
      'Next run still OK, or alerts with a real reason.'));
  return { kind: 'monitor', title: 'Monitoring / drift alert (#17)',
    health: alert ? Math.max(0, (scoreAfter ?? 50) - regressions.length * 5) : (scoreAfter ?? 100),
    alert, reasons, regressions, fixed, newCritical, scoreBefore, scoreAfter, drop,
    alertTitle: title, alertText: text,
    summary: { alert: alert ? 'YES' : 'no', alertTitle: title, scoreBefore: scoreBefore ?? '—',
      scoreAfter: scoreAfter ?? '—', drop: drop ?? '—',
      regressions: regressions.length, fixed: fixed.length,
      newCritical: newCritical.length },
    tables: [{ title: 'Regressions vs baseline', headers: ['Page', 'Check', 'Severity', 'Observed'],
      rows: regressions.length ? regressions.map(r => [r.page, r.check, r.severity, r.observed])
        : [['—', 'none', '—', '—']] }],
    issues: sortIssues(issues) };
}
// Payload generation. Secrets are NEVER embedded: Telegram chat id and
// tokens, webhook URLs and email addresses stay in env vars; payload files
// carry placeholders naming the env var to read at send time.
export function buildAlertPayloads(monitor, { target = '', env = {} } = {}) {
  const configured = {
    webhook: !!env.MENDSERP_WEBHOOK_URL,
    telegram: !!(env.MENDSERP_TELEGRAM_BOT_TOKEN && env.MENDSERP_TELEGRAM_CHAT_ID),
    email: !!(env.MENDSERP_EMAIL_WEBHOOK_URL && env.MENDSERP_ALERT_EMAIL),
  };
  const base = { source: 'mendserp', version: LOGS_AI_VERSION, target,
    alert: monitor.alert, title: monitor.alertTitle, text: monitor.alertText,
    scoreBefore: monitor.scoreBefore, scoreAfter: monitor.scoreAfter,
    regressions: monitor.regressions, fixed: monitor.fixed,
    generatedAt: new Date().toISOString() };
  return { configured,
    webhook: { ...base, content: monitor.alertText }, // Slack/Discord-compatible content+text
    telegram: { chat_id: '${MENDSERP_TELEGRAM_CHAT_ID}', text: monitor.alertText.slice(0, 4096),
      disable_web_page_preview: true,
      _sendTo: 'POST https://api.telegram.org/bot${MENDSERP_TELEGRAM_BOT_TOKEN}/sendMessage' },
    email: { to: '${MENDSERP_ALERT_EMAIL}', subject: monitor.alertTitle,
      text: monitor.alertText,
      html: `<h1>${escapeHtml(monitor.alertTitle)}</h1><pre>${escapeHtml(monitor.alertText)}</pre>`,
      _sendVia: 'POST ${MENDSERP_EMAIL_WEBHOOK_URL} (your email provider webhook) or save the .eml and send with your mailer' },
    eml: `To: \${MENDSERP_ALERT_EMAIL}\r\nSubject: ${monitor.alertTitle}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${monitor.alertText}\r\n` };
}
// Send ONLY what env configures. Returns per-channel status with secrets
// redacted; a channel without env is 'not-configured', never an error.
export async function sendAlerts(monitor, { target = '', env = process.env,
  fetchImpl = globalThis.fetch } = {}) {
  const payloads = buildAlertPayloads(monitor, { target, env });
  const results = [];
  const attempt = async (channel, configured, fn) => {
    if (!configured) { results.push({ channel, status: 'not-configured',
      detail: 'env not set — payload generated only, nothing sent' }); return; }
    if (!monitor.alert) { results.push({ channel, status: 'skipped-no-alert',
      detail: 'no drift beyond thresholds; alerts send only on alert' }); return; }
    try {
      const res = await fn();
      results.push({ channel, status: res.ok ? 'sent' : `failed-http-${res.status}`,
        detail: redactSecret(`HTTP ${res.status}`) });
    } catch (e) {
      results.push({ channel, status: 'failed', detail: redactSecret(e.message) });
    }
  };
  await attempt('webhook', payloads.configured.webhook, () => fetchImpl(env.MENDSERP_WEBHOOK_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payloads.webhook) }));
  await attempt('telegram', payloads.configured.telegram, () => fetchImpl(
    `https://api.telegram.org/bot${env.MENDSERP_TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.MENDSERP_TELEGRAM_CHAT_ID,
        text: payloads.telegram.text, disable_web_page_preview: true }) }));
  await attempt('email', payloads.configured.email, () => fetchImpl(env.MENDSERP_EMAIL_WEBHOOK_URL, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ to: env.MENDSERP_ALERT_EMAIL, subject: payloads.email.subject,
      text: payloads.email.text, html: payloads.email.html }) }));
  return { results, payloads };
}
// Local cron + CI plan generation (files as strings; caller writes them).
export function generateMonitorPlan({ target = 'https://example.com', schedule = '0 6 * * *',
  failUnder = 80, maxDrop = 5 } = {}) {
  const cron = `# Mendserp SEO drift monitor — local cron. Secrets stay in env, never in this file.
# 1) Save a baseline once:  node scripts/audit.mjs ${target} --crawl --ci > mendserp-baseline.json
# 2) Put alert env in a private file (chmod 600), e.g. ~/.mendserp-env:
#    MENDSERP_WEBHOOK_URL=...            (optional)
#    MENDSERP_TELEGRAM_BOT_TOKEN=...     (optional, with chat id)
#    MENDSERP_TELEGRAM_CHAT_ID=...
#    MENDSERP_EMAIL_WEBHOOK_URL=...      (optional, with alert email)
#    MENDSERP_ALERT_EMAIL=you@example.com
# 3) Install: crontab -e  and paste the line below.
${schedule} cd /path/to/mendserp && set -a; . ~/.mendserp-env; set +a; node scripts/audit.mjs ${target} --crawl --ci > /tmp/mendserp-current.json; node scripts/intel.mjs monitor mendserp-baseline.json /tmp/mendserp-current.json --target ${target} --max-drop ${maxDrop} --fail-under ${failUnder} --send --ci >> ~/mendserp-monitor.log 2>&1
`;
  const githubActions = `# Mendserp SEO drift monitor — GitHub Actions (scheduled).
# Add alert secrets in repo Settings -> Secrets (never commit them):
#   MENDSERP_WEBHOOK_URL / MENDSERP_TELEGRAM_BOT_TOKEN / MENDSERP_TELEGRAM_CHAT_ID
#   MENDSERP_EMAIL_WEBHOOK_URL / MENDSERP_ALERT_EMAIL   (all optional)
name: Mendserp SEO monitor
on:
  schedule:
    - cron: '${schedule}'   # UTC
  workflow_dispatch:
permissions:
  contents: read
jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - name: Audit current site
        run: node scripts/audit.mjs ${target} --crawl --ci > current.json || true
      - name: Compare with committed baseline and alert on drift
        env:
          MENDSERP_WEBHOOK_URL: \${{ secrets.MENDSERP_WEBHOOK_URL }}
          MENDSERP_TELEGRAM_BOT_TOKEN: \${{ secrets.MENDSERP_TELEGRAM_BOT_TOKEN }}
          MENDSERP_TELEGRAM_CHAT_ID: \${{ secrets.MENDSERP_TELEGRAM_CHAT_ID }}
          MENDSERP_EMAIL_WEBHOOK_URL: \${{ secrets.MENDSERP_EMAIL_WEBHOOK_URL }}
          MENDSERP_ALERT_EMAIL: \${{ secrets.MENDSERP_ALERT_EMAIL }}
        run: node scripts/intel.mjs monitor mendserp-baseline.json current.json --target ${target} --max-drop ${maxDrop} --fail-under ${failUnder} --send --ci
`;
  return { kind: 'monitor-plan', title: 'Monitoring plan (#17: local cron + CI)',
    health: 100,
    summary: { target, schedule, failUnder, maxDrop,
      sendsOnlyWhen: 'env configured AND drift alert triggers' },
    files: [{ path: 'mendserp-monitor.cron', content: cron },
      { path: '.github/workflows/mendserp-monitor.yml', content: githubActions }],
    tables: [{ title: 'Generated plan files (review, then install)',
      headers: ['File', 'What it does'],
      rows: [['mendserp-monitor.cron', `Local cron ${schedule}: audit, compare baseline, alert via env-configured channels`],
        ['.github/workflows/mendserp-monitor.yml', 'Scheduled GitHub Actions job; secrets from repo Secrets, never committed'],
        ['mendserp-baseline.json', 'You create once with audit --ci and commit it; refresh only after reviewed changes']] }],
    issues: [makeIssue('monitor-plan-review', 'low', target,
      'Review the generated plan before installing it',
      `target ${target}, schedule "${schedule}", fail-under ${failUnder}, max-drop ${maxDrop}`,
      'A monitor with a stale baseline or wrong target alerts for the wrong reason and gets ignored.',
      'Create the baseline, set only the alert env vars you want, install cron OR the Actions workflow, then trigger one manual run.',
      ['node scripts/audit.mjs ' + target + ' --crawl --ci > mendserp-baseline.json',
        'Set alert env/secrets (optional channels).',
        'Install one schedule and run it once by hand.'],
      'Manual run reports OK (or a true alert) and exit code matches.')] };
}
