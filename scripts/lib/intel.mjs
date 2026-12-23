// Mendserp v1.0 "Graph + Fix" intelligence (original implementation).
//
// Pure, dependency-free analyzers that sit beside the core audit:
//   #3  internal-link graph + visual map (in/out, anchor quality,
//       iterative link score, depth, orphans)
//   #5  framework-aware fix plans (Next.js / Astro / WordPress Yoast +
//       Rank Math / Shopify / Hugo), redirect maps, internal-link
//       suggestions, schema generate + validate, image dimensions
//   #13 content intelligence (near-duplicate shingles, cannibalization,
//       thin content, readability, direct answer, entities, E-E-A-T)
//   #14 image depth (format/size, WebP/AVIF, lazy, srcset, LCP preload,
//       oversized)
//   #15 competitor compare of two crawls/audits
//   #16 Google Search Console / Bing Webmaster CSV import (priority,
//       striking distance, decay)
//
// Every analyzer returns the same shape so one renderer serves all:
//   { kind, title, health (0-100), summary, tables[], issues[], ...data }
// Every issue is Problem -> Why -> Exact Solution -> A-to-Z beginner steps -> Code example -> Verify with a
// proof trace (page -> observed -> exact change -> verify). Nothing here
// invents content: suggestions reuse only facts already on the page
// (title, description, headings, dates, authors) or mark the gap MANUAL.
import { enrichIssueGuide } from './guide.mjs';
import { parseHtml, decode, escapeHtml, progressBar } from './seo.mjs';
import { SCHEMA_REQUIRED } from './crawl.mjs';

export const INTEL_VERSION = '1.0.0';

// ---------------------------------------------------------------- helpers
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null;
};
const stripTags = s => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const round1 = n => Math.round(n * 10) / 10;
export const STOPWORDS = new Set(('the a an and or of to in on for with is are was were be been it its this that these those you your we our they their as at by from not but can will how what when where which who whom why all any each more most other some such no nor only own same so than too very just should now i me my he she his her them us if then into about over after before between through during out up down off again further once here there').split(' '));
export const tokens = text => (String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) || [])
  .map(t => t.replace(/^-+|-+$/g, '')).filter(t => t.length > 2 && !STOPWORDS.has(t));
const tokenSet = text => new Set(tokens(text));
export function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0; for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}
function makeIssue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem,
      exactChange: solution, why, verify } });
}
const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
const sortIssues = issues => issues.sort((a, b) =>
  sevRank[a.severity] - sevRank[b.severity] || String(a.page).localeCompare(String(b.page)) || a.id.localeCompare(b.id));
// Health: share of units (pages/images/rows) with no issue, minus a small
// penalty per high/critical issue. A checklist number, not a ranking claim.
function healthOf(units, issues) {
  if (!units) return 100;
  const bad = new Set(issues.map(i => i.unit || i.page)).size;
  const heavy = issues.filter(i => i.severity === 'critical' || i.severity === 'high').length;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - bad / units) - Math.min(20, heavy * 2))));
}

// ------------------------------------------------------------ page extract
// One normalized page record from raw HTML. `url` may be absolute or a
// site-relative path ("/about.html"); relative hrefs resolve against it.
export function extractPage(html, url = '/') {
  const p = parseHtml(html);
  const visible = html.replace(/<head[\s\S]*?<\/head>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const anchors = [...visible.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m => ({
    href: attr('<a' + m[1] + '>', 'href'), text: stripTags(m[2]),
    rel: attr('<a' + m[1] + '>', 'rel') || '',
    ariaLabel: attr('<a' + m[1] + '>', 'aria-label') || '',
  })).filter(a => a.href);
  const images = [...visible.matchAll(/<img\b[^>]*>/gi)].map(m => {
    const t = m[0];
    return { src: attr(t, 'src') || attr(t, 'data-src') || '', alt: attr(t, 'alt'),
      width: attr(t, 'width'), height: attr(t, 'height'), loading: attr(t, 'loading'),
      srcset: attr(t, 'srcset'), sizes: attr(t, 'sizes'),
      fetchpriority: attr(t, 'fetchpriority'), decoding: attr(t, 'decoding') };
  });
  const pictures = [...visible.matchAll(/<source\b[^>]*>/gi)]
    .map(m => ({ type: attr(m[0], 'type'), srcset: attr(m[0], 'srcset') })).filter(s => s.srcset);
  const preloads = [...html.matchAll(/<link\b[^>]*>/gi)]
    .filter(m => /rel\s*=\s*["']preload["']/i.test(m[0]))
    .map(m => ({ href: attr(m[0], 'href'), as: attr(m[0], 'as'), fetchpriority: attr(m[0], 'fetchpriority') }));
  const headings = [...visible.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
    .map(m => ({ level: +m[1], text: stripTags(m[2]) })).filter(h => h.text);
  const paragraphs = [...visible.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => stripTags(m[1])).filter(t => t.split(/\s+/).length >= 4);
  const bodyText = stripTags(visible.replace(/<[^>]+>/g, ' '));
  const meta = name => {
    for (const m of html.matchAll(/<meta\b[^>]*>/gi))
      if ((attr(m[0], 'name') || attr(m[0], 'property') || '').toLowerCase() === name)
        return attr(m[0], 'content');
    return null;
  };
  const jsonLd = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
  return {
    url, title: p.title, description: p.description, canonical: p.canonical,
    lang: p.lang, h1: p.h1, headings, paragraphs, text: bodyText,
    wordCount: bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0,
    anchors, images, pictures, preloads, jsonLd,
    schemaTypes: p.schemaTypes, framework: p.framework,
    author: meta('author') || meta('article:author'),
    datePublished: meta('article:published_time') || meta('date') ||
      (html.match(/<time\b[^>]*datetime\s*=\s*["']([^"']+)["']/i) || [])[1] || null,
    dateModified: meta('article:modified_time'),
    ogImage: p.ogImage,
  };
}

// Normalize any internal reference to a graph node id: pathname with
// index.html folded to its folder and no trailing slash (except root).
export function nodeId(raw, pageUrl = '/') {
  try {
    const base = /^https?:\/\//i.test(pageUrl) ? pageUrl : 'https://mendserp.local' +
      (pageUrl.startsWith('/') ? pageUrl : '/' + pageUrl);
    const u = new URL(raw, base);
    let path = decodeURIComponent(u.pathname);
    path = path.replace(/\/index\.html?$/i, '/').replace(/\.html?$/i, '');
    if (path.length > 1) path = path.replace(/\/+$/, '');
    return path || '/';
  } catch { return null; }
}
const isInternalHref = (href, pageUrl) => {
  if (!href || /^(mailto:|tel:|javascript:|data:|#)/i.test(href)) return false;
  if (!/^https?:\/\//i.test(href) && !href.startsWith('//')) return true;
  try {
    const pageOrigin = /^https?:\/\//i.test(pageUrl) ? new URL(pageUrl).origin : null;
    const hrefOrigin = new URL(href.startsWith('//') ? 'https:' + href : href).origin;
    return pageOrigin ? hrefOrigin === pageOrigin : false;
  } catch { return false; }
};

// ------------------------------------------------------- #3 link graph
const GENERIC_ANCHORS = new Set(['click here', 'here', 'read more', 'more', 'link', 'this', 'this page', 'learn more', 'go', 'see more', 'details', 'info', 'website', 'page']);
export function anchorQuality(text) {
  const t = (text || '').trim().toLowerCase();
  if (!t) return { score: 0, label: 'empty' };
  if (GENERIC_ANCHORS.has(t)) return { score: 20, label: 'generic' };
  if (/^https?:\/\//.test(t)) return { score: 40, label: 'raw-url' };
  const words = t.split(/\s+/).length;
  if (words === 1) return { score: 60, label: 'single-word' };
  if (words > 10) return { score: 70, label: 'very-long' };
  return { score: 100, label: 'descriptive' };
}

export function buildLinkGraph(pages, { home = null } = {}) {
  const nodes = new Map();
  for (const pg of pages) {
    const id = nodeId(pg.url, pg.url);
    if (!nodes.has(id)) nodes.set(id, { id, url: pg.url, title: pg.title || '',
      inFrom: new Set(), outTo: new Set(), anchorsIn: [], depth: null, linkScore: 0 });
  }
  const edges = [];
  for (const pg of pages) {
    const from = nodeId(pg.url, pg.url);
    for (const a of pg.anchors || []) {
      if (!isInternalHref(a.href, pg.url)) continue;
      const to = nodeId(a.href, pg.url);
      if (!to || to === from || !nodes.has(to)) continue;
      const q = anchorQuality(a.text || a.ariaLabel);
      edges.push({ from, to, anchor: a.text || a.ariaLabel || '', quality: q.label, qualityScore: q.score });
      nodes.get(from).outTo.add(to);
      nodes.get(to).inFrom.add(from);
      nodes.get(to).anchorsIn.push({ from, anchor: a.text || a.ariaLabel || '', quality: q.label });
    }
  }
  // Depth: BFS from home ("/" if present, else the shallowest page).
  const homeId = home && nodes.has(home) ? home
    : nodes.has('/') ? '/' : [...nodes.keys()].sort((a, b) => a.length - b.length)[0];
  if (homeId) {
    nodes.get(homeId).depth = 0;
    const queue = [homeId];
    while (queue.length) {
      const cur = queue.shift();
      for (const to of nodes.get(cur).outTo)
        if (nodes.get(to).depth == null) { nodes.get(to).depth = nodes.get(cur).depth + 1; queue.push(to); }
    }
  }
  // Iterative link score (PageRank-style, damping 0.85): a page linked
  // from strong pages scores higher. Normalized so the strongest = 100.
  const ids = [...nodes.keys()], n = ids.length || 1;
  let score = Object.fromEntries(ids.map(id => [id, 1 / n]));
  for (let iter = 0; iter < 100; iter++) {
    const next = Object.fromEntries(ids.map(id => [id, 0.15 / n]));
    let dangling = 0;
    for (const id of ids) {
      const out = [...nodes.get(id).outTo];
      if (!out.length) { dangling += score[id]; continue; }
      for (const to of out) next[to] += 0.85 * score[id] / out.length;
    }
    for (const id of ids) next[id] += 0.85 * dangling / n;
    const delta = ids.reduce((s, id) => s + Math.abs(next[id] - score[id]), 0);
    score = next;
    if (delta < 1e-9) break;
  }
  const max = Math.max(...Object.values(score), 1e-12);
  const list = ids.map(id => {
    const nd = nodes.get(id);
    return { id, url: nd.url, title: nd.title, inlinks: nd.inFrom.size,
      outlinks: nd.outTo.size, inFrom: [...nd.inFrom].sort(), outTo: [...nd.outTo].sort(),
      depth: nd.depth, orphan: id !== homeId && nd.inFrom.size === 0,
      unreachable: nd.depth == null, linkScore: round1(score[id] / max * 100),
      anchorsIn: nd.anchorsIn };
  }).sort((a, b) => b.linkScore - a.linkScore || a.id.localeCompare(b.id));
  // Anchor issues: generic/empty, same anchor -> many targets, and
  // over-optimized (one exact anchor repeated from many pages).
  const issues = [];
  const anchorTargets = new Map(), anchorCounts = new Map();
  for (const e of edges) {
    const key = e.anchor.trim().toLowerCase();
    if (key) {
      if (!anchorTargets.has(key)) anchorTargets.set(key, new Set());
      anchorTargets.get(key).add(e.to);
      anchorCounts.set(key + '→' + e.to, (anchorCounts.get(key + '→' + e.to) || 0) + 1);
    }
    if (e.quality === 'empty' || e.quality === 'generic')
      issues.push(makeIssue('anchor-quality', 'medium', e.from,
        `${e.quality === 'empty' ? 'Empty' : 'Generic'} anchor text linking to ${e.to}`,
        `${e.from} -> ${e.to} anchor="${e.anchor || '(empty)'}"`,
        'Anchor text tells search engines and AI assistants what the target page is about; "click here" wastes that signal and hurts accessibility.',
        `<a href="${e.to}">[descriptive words naming the target page]</a>`,
        ['Open the source page file.', 'Replace the anchor text with words that name the target topic (the target title is a good start).', 'Keep anchors varied and natural across pages.'],
        'Re-run: node scripts/intel.mjs graph <dir> — the anchor-quality issue for this link is gone.'));
  }
  for (const [anchor, targets] of anchorTargets)
    if (targets.size >= 3)
      issues.push(makeIssue('anchor-ambiguous', 'low', [...targets][0],
        `Same anchor "${anchor}" points to ${targets.size} different pages`,
        `anchor "${anchor}" -> ${[...targets].join(', ')}`,
        'One anchor naming several targets confuses engines about which page owns that topic.',
        'Give each target its own descriptive anchor.',
        ['List every link using this anchor.', 'Rewrite each anchor to name its own target page.'],
        'Re-run the graph: no anchor-ambiguous issue for this anchor.'));
  for (const [key, count] of anchorCounts)
    if (count >= 5) {
      const [anchor, to] = key.split('→');
      issues.push(makeIssue('anchor-over-optimized', 'low', to,
        `Exact anchor "${anchor}" repeated ${count} times to ${to}`,
        `${count} internal links use the identical anchor "${anchor}"`,
        'Identical exact-match anchors everywhere look engineered; natural variation reads better and is safer.',
        'Vary the anchor wording while keeping it descriptive.',
        ['Keep 1-2 exact anchors.', 'Reword the rest naturally (synonyms, partial phrases, page title variants).'],
        'Re-run the graph: anchor-over-optimized is gone.'));
    }
  for (const nd of list) {
    if (nd.orphan)
      issues.push(makeIssue('orphan-page', 'high', nd.id,
        `Orphan page: nothing links to ${nd.id}`,
        `${nd.id} — inlinks 0, depth ${nd.depth ?? 'unreachable'}, link score ${nd.linkScore}`,
        'Pages with no internal links get little authority, are crawled rarely, and visitors cannot find them.',
        `Add a link from a related page, e.g. <a href="${nd.id}">${nd.title || '[descriptive anchor]'}</a>`,
        ['Pick 1-3 related pages (see internal-link suggestions in the fix plan).', 'Add the link inside real content with descriptive anchor text.', 'Re-run the graph to confirm inlinks > 0.'],
        'Re-run: node scripts/intel.mjs graph <dir> — page shows inlinks >= 1 and a depth.'));
    else if (nd.depth != null && nd.depth >= 4)
      issues.push(makeIssue('deep-page', 'medium', nd.id,
        `Deep page: ${nd.id} is ${nd.depth} clicks from home`,
        `${nd.id} — depth ${nd.depth}, inlinks ${nd.inlinks}, link score ${nd.linkScore}`,
        'Deep pages are crawled less and pass/receive less internal authority.',
        `Link ${nd.id} from a hub page closer to home.`,
        ['Find a related page at depth 1-2.', 'Add a descriptive in-content link to this page.'],
        'Re-run the graph: depth is 3 or less.'));
    if (nd.outlinks === 0 && list.length > 1)
      issues.push(makeIssue('dead-end-page', 'low', nd.id,
        `Dead-end page: ${nd.id} links nowhere internally`,
        `${nd.id} — outlinks 0, inlinks ${nd.inlinks}`,
        'Dead ends trap visitors and stop authority flowing to related pages.',
        'Add 2-3 links to related pages on this site.',
        ['Choose related pages a reader would want next.', 'Link them with descriptive anchors.'],
        'Re-run the graph: outlinks > 0.'));
  }
  const orphans = list.filter(x => x.orphan).length;
  const avgQuality = edges.length ? Math.round(edges.reduce((s, e) => s + e.qualityScore, 0) / edges.length) : 100;
  const summary = { pages: list.length, edges: edges.length, orphans,
    deep: list.filter(x => x.depth >= 4).length,
    unreachable: list.filter(x => x.unreachable).length,
    anchorQuality: avgQuality,
    reachablePct: list.length ? Math.round(list.filter(x => !x.unreachable).length / list.length * 100) : 100 };
  return { kind: 'graph', title: 'Internal-link graph', home: homeId,
    health: healthOf(list.length, issues), summary, nodes: list, edges,
    issues: sortIssues(issues),
    tables: [{ title: 'Pages by link score (iterative, strongest = 100)',
      headers: ['Page', 'In', 'Out', 'Depth', 'Link score', 'Orphan'],
      rows: list.map(x => [x.id, x.inlinks, x.outlinks, x.depth ?? '—', x.linkScore, x.orphan ? 'YES' : '']) }] };
}

// Standalone visual map: columns = depth, node size = link score,
// orphan/unreachable in red. Self-contained, no external assets.
export function renderGraphHtml(graph) {
  const byDepth = new Map();
  for (const nd of graph.nodes) {
    const d = nd.depth == null ? 'x' : nd.depth;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d).push(nd);
  }
  const depths = [...byDepth.keys()].sort((a, b) => (a === 'x' ? 99 : a) - (b === 'x' ? 99 : b));
  const colW = 230, rowH = 64;
  const width = Math.max(640, depths.length * colW + 40);
  const height = Math.max(320, Math.max(...depths.map(d => byDepth.get(d).length)) * rowH + 90);
  const pos = new Map();
  depths.forEach((d, ci) => byDepth.get(d).forEach((nd, ri) =>
    pos.set(nd.id, { x: 40 + ci * colW, y: 70 + ri * rowH, nd })));
  const lines = graph.edges.filter(e => pos.has(e.from) && pos.has(e.to)).map(e => {
    const a = pos.get(e.from), b = pos.get(e.to);
    return `<line x1="${a.x + 14}" y1="${a.y}" x2="${b.x - 14}" y2="${b.y}" stroke="#8b7fd4" stroke-opacity="0.35"/>`;
  }).join('');
  const circles = [...pos.values()].map(({ x, y, nd }) => {
    const r = 7 + nd.linkScore / 100 * 13;
    const fill = nd.orphan || nd.unreachable ? '#d64545' : nd.depth === 0 ? '#3d0185' : '#6d5bd0';
    return `<g><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${fill}"><title>${escapeHtml(nd.id)} — in ${nd.inlinks}, out ${nd.outlinks}, depth ${nd.depth ?? 'unreachable'}, link score ${nd.linkScore}</title></circle>` +
      `<text x="${x + r + 5}" y="${y + 4}" font-size="12" fill="currentColor">${escapeHtml(nd.id.length > 26 ? nd.id.slice(0, 25) + '…' : nd.id)} (${nd.linkScore})</text></g>`;
  }).join('');
  const colLabels = depths.map((d, ci) =>
    `<text x="${40 + ci * colW}" y="34" font-size="13" font-weight="bold" fill="currentColor">${d === 'x' ? 'Unreachable' : 'Depth ' + d}</text>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Mendserp internal-link map</title><style>body{font-family:system-ui,sans-serif;margin:24px;background:#14101f;color:#f5f4fc}` +
    `@media(prefers-color-scheme:light){body{background:#faf9ff;color:#1e023f}}.muted{opacity:.75}</style></head><body>` +
    `<h1>Internal-link map</h1><p class="muted">Columns = clicks from home. Circle size = iterative link score (strongest = 100). ` +
    `Red = orphan or unreachable. ${graph.summary.pages} pages, ${graph.summary.edges} internal links, ${graph.summary.orphans} orphan(s), ` +
    `anchor quality ${graph.summary.anchorQuality}%. Hover a circle for in/out/depth/score.</p>` +
    `<svg width="${width}" height="${height}" role="img" aria-label="Internal link graph">${colLabels}${lines}${circles}</svg>` +
    `<p class="muted">Generated by Mendserp v${INTEL_VERSION} — a checklist visual, not a ranking guarantee.</p></body></html>\n`;
}

// ------------------------------------------------- #13 content intelligence
export function shingles(text, size = 5) {
  const words = String(text || '').toLowerCase().match(/[a-z0-9']+/g) || [];
  const out = new Set();
  for (let i = 0; i + size <= words.length; i++) out.add(words.slice(i, i + size).join(' '));
  return out;
}
const syllables = word => {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  return Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length);
};
export function readability(text) {
  const sentences = String(text || '').split(/[.!?]+/).map(s => s.trim()).filter(s => s.split(/\s+/).length >= 3);
  const words = String(text || '').match(/[A-Za-z']+/g) || [];
  if (!sentences.length || words.length < 30) return null;
  const asl = words.length / sentences.length;
  const asw = words.reduce((s, w) => s + syllables(w), 0) / words.length;
  const flesch = Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * asl - 84.6 * asw)));
  const grade = round1(Math.max(0, 0.39 * asl + 11.8 * asw - 15.59));
  return { flesch, grade, avgSentenceWords: round1(asl),
    label: flesch >= 70 ? 'easy' : flesch >= 50 ? 'fairly easy' : flesch >= 30 ? 'difficult' : 'very difficult' };
}
// Capitalized multi-word phrases that recur — a transparent entity proxy,
// not NER. Sentence-initial single words are ignored by requiring either
// a multi-word phrase or a repeat.
export function entitiesOf(text, limit = 8) {
  const counts = new Map();
  for (const m of String(text || '').matchAll(/\b([A-Z][a-zA-Z0-9]+(?:\s+(?:of|the|and|for)\s+|\s+)(?:[A-Z][a-zA-Z0-9]+\s*)+|[A-Z][a-zA-Z0-9]{2,})\b/g)) {
    const e = m[1].replace(/\s+/g, ' ').trim();
    if (e.length < 3 || /^(The|This|That|When|What|How|Why|You|Your|Our|It|In|On|For|And|But)$/.test(e)) continue;
    counts.set(e, (counts.get(e) || 0) + 1);
  }
  return [...counts.entries()].filter(([e, c]) => c >= 2 || e.includes(' '))
    .sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name, count]) => ({ name, count }));
}
function directAnswerOf(pg) {
  const first = (pg.paragraphs || [])[0] || '';
  const words = first.split(/\s+/).filter(Boolean).length;
  const hasDefinition = /\b(is|are|means|refers to)\b/i.test(first);
  const questionHeading = (pg.headings || []).some(h => /\?$/.test(h.text) ||
    /^(what|how|why|when|where|which|who)\b/i.test(h.text));
  const score = (words >= 25 && words <= 90 ? 50 : words > 0 ? 20 : 0) +
    (hasDefinition ? 25 : 0) + (questionHeading ? 25 : 0);
  return { score, firstParagraphWords: words, hasDefinition, questionHeading };
}
function eeatOf(pg) {
  const hrefs = (pg.anchors || []).map(a => (a.href || '').toLowerCase());
  const signals = {
    author: !!pg.author || (pg.jsonLd || []).some(s => JSON.stringify(s).includes('"author"')),
    date: !!(pg.datePublished || pg.dateModified),
    aboutOrContact: hrefs.some(h => /(about|contact|team)/.test(h)),
    externalCitations: (pg.anchors || []).filter(a => /^https?:\/\//i.test(a.href || '') &&
      !pg.url.startsWith(new URL(a.href).origin)).length,
    schema: (pg.schemaTypes || []).length > 0,
  };
  const score = Math.round(([signals.author, signals.date, signals.aboutOrContact,
    signals.externalCitations > 0, signals.schema].filter(Boolean).length / 5) * 100);
  return { score, signals };
}

export function analyzeContent(pages) {
  const issues = [];
  const rows = pages.map(pg => {
    const read = readability(pg.text);
    const da = directAnswerOf(pg);
    const eeat = eeatOf(pg);
    const entities = entitiesOf(pg.text);
    const thin = pg.wordCount < 300;
    if (thin) issues.push(makeIssue('thin-content', pg.wordCount < 100 ? 'high' : 'medium', pg.url,
      `Thin content: ${pg.wordCount} words on ${pg.url}`,
      `${pg.url} — ${pg.wordCount} words (aim 300+ for a page meant to rank; utility pages may be exempt)`,
      'Very thin pages rarely satisfy search intent or earn AI citations.',
      'MANUAL: expand with real answers — what it is, who it is for, how it works, proof, FAQ. Mendserp will not invent the content.',
      ['Write the direct answer first (40-60 words).', 'Add sections for each sub-question a visitor would ask.', 'Add one concrete example or data point you can stand behind.'],
      'Re-run: node scripts/intel.mjs content <dir> — word count >= 300.'));
    if (read && read.flesch < 50) issues.push(makeIssue('readability', 'low', pg.url,
      `Hard to read: Flesch ${read.flesch} (${read.label}), grade ${read.grade}`,
      `${pg.url} — avg sentence ${read.avgSentenceWords} words, Flesch ${read.flesch}`,
      'Dense text loses mobile readers and is harder for AI assistants to quote accurately.',
      'Shorten sentences (aim under 20 words), prefer plain words, break walls of text with headings/lists.',
      ['Split sentences longer than ~25 words.', 'Replace jargon with the plain word where meaning allows.', 'Add a heading or list every 150-300 words.'],
      'Re-run content analysis: Flesch >= 50.'));
    if (da.score < 50 && pg.wordCount >= 100) issues.push(makeIssue('direct-answer', 'medium', pg.url,
      `No direct answer up top (score ${da.score}/100)`,
      `${pg.url} — first paragraph ${da.firstParagraphWords} words, definition ${da.hasDefinition ? 'yes' : 'no'}, question heading ${da.questionHeading ? 'yes' : 'no'}`,
      'Search engines and AI answers lift the first clear, self-contained answer; burying it loses the citation.',
      'Open with a 40-60 word paragraph that directly answers the page\'s main question, then expand.',
      ['State the answer in sentence one (X is … / To do X, …).', 'Keep it self-contained: no "as mentioned above".', 'Use a question-style H2 for the main sub-questions.'],
      'Re-run content analysis: direct-answer score >= 50.'));
    if (eeat.score < 60) {
      const missing = Object.entries(eeat.signals).filter(([, v]) => !v || v === 0).map(([k]) => k);
      issues.push(makeIssue('eeat-signals', 'medium', pg.url,
        `Weak E-E-A-T signals (${eeat.score}/100): missing ${missing.join(', ')}`,
        `${pg.url} — author ${eeat.signals.author ? 'yes' : 'no'}, date ${eeat.signals.date ? 'yes' : 'no'}, about/contact link ${eeat.signals.aboutOrContact ? 'yes' : 'no'}, external citations ${eeat.signals.externalCitations}, schema ${eeat.signals.schema ? 'yes' : 'no'}`,
        'Experience/Expertise/Authoritativeness/Trust signals help engines and readers decide your page is credible — especially for money/health topics.',
        'MANUAL: add only true signals — real author name + bio link, published/updated date, about/contact page, citations to credible sources.',
        ['Add the real author (meta author or Article schema author).', 'Show published/updated dates.', 'Link an about/contact page and cite sources for claims.'],
        'Re-run content analysis: E-E-A-T score rises with each true signal added.'));
    }
    return { url: pg.url, title: pg.title || '', words: pg.wordCount, thin,
      readability: read, directAnswer: da, eeat, entities };
  });
  // Near-duplicates: 5-word shingle Jaccard. Cannibalization: title+H1
  // topic overlap high while bodies differ (two pages chasing one query).
  const pairs = [], cannibalization = [];
  const shingleSets = pages.map(pg => shingles(pg.text));
  const topicSets = pages.map(pg => tokenSet([pg.title || '', ...(pg.h1 || []),
    ...(pg.headings || []).filter(h => h.level === 2).map(h => h.text)].join(' ')));
  for (let i = 0; i < pages.length; i++) for (let j = i + 1; j < pages.length; j++) {
    const sim = shingleSets[i].size && shingleSets[j].size ? jaccard(shingleSets[i], shingleSets[j]) : 0;
    const topic = jaccard(topicSets[i], topicSets[j]);
    if (sim >= 0.35) {
      pairs.push({ a: pages[i].url, b: pages[j].url, similarity: round1(sim * 100) });
      issues.push(makeIssue('near-duplicate', sim >= 0.7 ? 'high' : 'medium', pages[i].url,
        `Near-duplicate content: ${pages[i].url} vs ${pages[j].url} (${round1(sim * 100)}% shingle overlap)`,
        `5-word shingle Jaccard ${round1(sim * 100)}% between ${pages[i].url} and ${pages[j].url}`,
        'Near-duplicates split ranking signals and force engines to pick one — often not the one you want.',
        'Merge into the stronger page + 301 the other, or rewrite each around a distinct intent and canonicalize deliberately.',
        ['Decide which page should own this topic.', 'Move any unique value into it.', '301-redirect (or canonicalize) the duplicate; update internal links.'],
        'Re-run content analysis: the pair no longer appears.'));
    } else if (topic >= 0.5 && topicSets[i].size >= 3 && topicSets[j].size >= 3) {
      cannibalization.push({ a: pages[i].url, b: pages[j].url, topicOverlap: round1(topic * 100) });
      issues.push(makeIssue('cannibalization', 'medium', pages[i].url,
        `Possible keyword cannibalization: ${pages[i].url} vs ${pages[j].url} (topic overlap ${round1(topic * 100)}%)`,
        `title/H1/H2 token overlap ${round1(topic * 100)}% between ${pages[i].url} and ${pages[j].url}; body overlap only ${round1(sim * 100)}%`,
        'Two pages targeting the same query compete with each other; neither gets the full signal.',
        'Give each page one distinct primary topic: retitle/re-head the weaker one, or merge + redirect.',
        ['Check Search Console: are both pages getting impressions for the same query?', 'Assign one primary query per page.', 'Retitle/H1 the other page to its own intent and cross-link with distinct anchors.'],
        'Re-run content analysis + check Search Console queries per page after 2-4 weeks.'));
    }
  }
  const summary = { pages: pages.length, thin: rows.filter(r => r.thin).length,
    nearDuplicatePairs: pairs.length, cannibalizationPairs: cannibalization.length,
    avgWords: pages.length ? Math.round(rows.reduce((s, r) => s + r.words, 0) / pages.length) : 0,
    avgDirectAnswer: pages.length ? Math.round(rows.reduce((s, r) => s + r.directAnswer.score, 0) / pages.length) : 0,
    avgEeat: pages.length ? Math.round(rows.reduce((s, r) => s + r.eeat.score, 0) / pages.length) : 0 };
  return { kind: 'content', title: 'Content intelligence',
    health: healthOf(pages.length, issues), summary, pages: rows,
    nearDuplicates: pairs, cannibalization, issues: sortIssues(issues),
    tables: [{ title: 'Pages: depth, readability, direct answer, E-E-A-T',
      headers: ['Page', 'Words', 'Flesch', 'Direct answer', 'E-E-A-T', 'Top entities'],
      rows: rows.map(r => [r.url, r.words, r.readability?.flesch ?? '—', r.directAnswer.score,
        r.eeat.score, r.entities.slice(0, 3).map(e => e.name).join(', ') || '—']) }] };
}

// ------------------------------------------------------- #14 image depth
export function imageFormat(src = '') {
  const m = String(src).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase().replace('jpg', 'jpeg') : 'unknown';
}
// Intrinsic size from file headers (PNG/JPEG/GIF/WebP/SVG) — no decoding.
export function parseImageSize(buf) {
  if (!buf || buf.length < 10) return null;
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length >= 24 && b.toString('ascii', 1, 4) === 'PNG')
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), format: 'png' };
  if (b.toString('ascii', 0, 3) === 'GIF' && b.length >= 10)
    return { width: b.readUInt16LE(6), height: b.readUInt16LE(8), format: 'gif' };
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk segments to SOF0/2
    let off = 2;
    while (off + 9 < b.length) {
      if (b[off] !== 0xff) { off++; continue; }
      const marker = b[off + 1], len = b.readUInt16BE(off + 2);
      if ((marker >= 0xc0 && marker <= 0xc3) && len >= 7)
        return { height: b.readUInt16BE(off + 5), width: b.readUInt16BE(off + 7), format: 'jpeg' };
      if (len < 2) break;
      off += 2 + len;
    }
    return null;
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X' && b.length >= 30)
      return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), format: 'webp' };
    if (kind === 'VP8L' && b.length >= 25) {
      const bits = b.readUInt32LE(21);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff), format: 'webp' };
    }
    if (kind === 'VP8 ' && b.length >= 30)
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, format: 'webp' };
    return null;
  }
  const head = b.toString('utf8', 0, Math.min(b.length, 2048));
  if (/<svg\b/i.test(head)) {
    const w = head.match(/\bwidth\s*=\s*["']([\d.]+)/i), h = head.match(/\bheight\s*=\s*["']([\d.]+)/i);
    const vb = head.match(/viewBox\s*=\s*["'][\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)["']/i);
    if (w && h) return { width: Math.round(+w[1]), height: Math.round(+h[1]), format: 'svg' };
    if (vb) return { width: Math.round(+vb[1]), height: Math.round(+vb[2]), format: 'svg' };
  }
  return null;
}

export function analyzeImages(pages, { fileInfo = {} } = {}) {
  const issues = [], rows = [];
  for (const pg of pages) {
    const imgs = pg.images || [];
    const modernPicture = (pg.pictures || []).some(s => /webp|avif/i.test(s.type || '') || /\.(webp|avif)\b/i.test(s.srcset || ''));
    imgs.forEach((img, idx) => {
      const format = imageFormat(img.src);
      const info = fileInfo[img.src] || {};
      const bytes = info.bytes ?? null, intrinsic = info.intrinsic || null;
      const declaredW = img.width ? +img.width : null;
      const oversized = !!((bytes != null && bytes > 200 * 1024) ||
        (intrinsic && declaredW && intrinsic.width > declaredW * 2 && intrinsic.width > 800) ||
        (intrinsic && intrinsic.width > 2400));
      const row = { page: pg.url, src: img.src, format, bytes,
        intrinsic, declared: { width: declaredW, height: img.height ? +img.height : null },
        alt: img.alt, lazy: /lazy/i.test(img.loading || ''), srcset: !!img.srcset,
        sizes: !!img.sizes, fetchpriority: img.fetchpriority || null, oversized,
        modern: ['webp', 'avif', 'svg'].includes(format) || modernPicture };
      rows.push(row);
      const where = `${pg.url} img[${idx}] ${img.src || '(no src)'}`;
      const pushImg = issue => { issue.unit = pg.url + '::' + img.src; issues.push(issue); };
      if (!img.src) return;
      if (['png', 'jpeg', 'gif', 'bmp'].includes(format) && !modernPicture)
        pushImg(makeIssue('image-format', 'medium', pg.url,
          `Legacy image format (${format}): ${img.src}`,
          `${where} — format ${format}${bytes ? `, ${Math.round(bytes / 1024)} KB` : ''}`,
          'WebP/AVIF are typically 25-50% smaller than JPEG/PNG at the same quality — faster LCP, less data for mobile visitors.',
          `<picture><source type="image/avif" srcset="[same image as .avif]"><source type="image/webp" srcset="[same image as .webp]"><img src="${img.src}" alt="${img.alt || '[real alt text]'}"${img.width ? ` width="${img.width}" height="${img.height}"` : ''}></picture>`,
          ['Convert the image to WebP (and AVIF if your pipeline supports it).', 'Serve via <picture> with the original as fallback, or your CDN image optimizer.', 'Keep width/height attributes.'],
          'Re-run: node scripts/intel.mjs images <dir> — format shows webp/avif or a modern <source>.'));
      if (oversized)
        pushImg(makeIssue('image-oversized', 'high', pg.url,
          `Oversized image: ${img.src}`,
          `${where} — ${bytes ? Math.round(bytes / 1024) + ' KB' : ''}${intrinsic ? ` intrinsic ${intrinsic.width}x${intrinsic.height}` : ''}${declaredW ? ` displayed width ${declaredW}` : ''}`,
          'Shipping far more pixels/bytes than displayed wastes bandwidth and delays Largest Contentful Paint.',
          `Resize to the largest displayed size (x2 for retina) and add srcset/sizes so phones download a small variant.`,
          ['Generate variants (e.g. 480w, 768w, 1200w).', 'Add srcset + sizes matching your layout.', 'Compress (WebP/AVIF, quality ~75-82).'],
          'Re-run images analysis: oversized flag cleared, bytes under ~200 KB.'));
      if (!img.width || !img.height)
        pushImg(makeIssue('image-dimensions', 'medium', pg.url,
          `Missing width/height: ${img.src}`,
          `${where} — width ${img.width || 'missing'}, height ${img.height || 'missing'}${intrinsic ? `; intrinsic ${intrinsic.width}x${intrinsic.height}` : ''}`,
          'Without dimensions the browser cannot reserve space, so the page jumps as images load (CLS).',
          intrinsic ? `<img src="${img.src}" width="${intrinsic.width}" height="${intrinsic.height}" alt="${img.alt || '[real alt text]'}">`
            : `<img src="${img.src}" width="[real width]" height="[real height]" alt="${img.alt || '[real alt text]'}">`,
          intrinsic ? ['Mendserp measured the local file — add these exact attributes (fix.mjs can apply them).', 'Keep CSS max-width:100%;height:auto for responsiveness.']
            : ['Open the image and note its real pixel size.', 'Add width/height attributes in that ratio.'],
          'Re-run images analysis: dimensions present.'));
      if (idx > 0 && !row.lazy && !/eager/i.test(img.loading || ''))
        pushImg(makeIssue('image-lazy', 'low', pg.url,
          `Below-fold image not lazy-loaded: ${img.src}`,
          `${where} — loading attribute missing (image #${idx + 1} on the page)`,
          'Eager-loading every image competes with the hero/LCP image for bandwidth.',
          `<img src="${img.src}" loading="lazy" decoding="async" alt="${img.alt || '[real alt text]'}">`,
          ['Add loading="lazy" decoding="async" to images below the first screen.', 'Never lazy-load the hero/LCP image.'],
          'Re-run images analysis: lazy flag true.'));
      if (!img.srcset && !modernPicture && format !== 'svg')
        pushImg(makeIssue('image-srcset', 'low', pg.url,
          `No responsive srcset: ${img.src}`,
          `${where} — srcset missing`,
          'Without srcset every phone downloads the desktop-size image.',
          `<img src="${img.src}" srcset="[480w variant] 480w, [768w variant] 768w, ${img.src} 1200w" sizes="(max-width: 768px) 100vw, 1200px" alt="${img.alt || '[real alt text]'}">`,
          ['Generate 2-3 width variants.', 'Add srcset + sizes matching the layout slot.'],
          'Re-run images analysis: srcset present.'));
      if (img.alt == null || img.alt === '')
        pushImg(makeIssue('image-alt', 'medium', pg.url,
          `Missing alt text: ${img.src}`,
          `${where} — alt ${img.alt == null ? 'attribute missing' : 'empty'}`,
          'Alt text serves blind visitors and image search; empty alt is only right for pure decoration.',
          'MANUAL: alt="[describe the image in a few words]" — Mendserp will not invent alt text.',
          ['Write alt that conveys the image content/purpose.', 'Use alt="" only for decorative images.'],
          'Re-run images analysis: alt present.'));
    });
    // LCP candidate: first image should be eager + fetchpriority=high and
    // ideally preloaded; lazy-loading it is a classic LCP killer.
    const first = imgs[0];
    if (first && first.src) {
      const preloaded = (pg.preloads || []).some(l => l.href && first.src.includes(l.href.split('/').pop()));
      if (/lazy/i.test(first.loading || ''))
        issues.push(makeIssue('lcp-lazy', 'high', pg.url,
          `First (likely LCP) image is lazy-loaded: ${first.src}`,
          `${pg.url} — first image loading="lazy"`,
          'Lazy-loading the hero image delays Largest Contentful Paint, a Core Web Vitals metric.',
          `<img src="${first.src}" fetchpriority="high" alt="${first.alt || '[real alt text]'}">`,
          ['Remove loading="lazy" from the hero image.', 'Add fetchpriority="high".', `Optionally preload: <link rel="preload" as="image" href="${first.src}">`],
          'Re-run images analysis + PageSpeed: LCP image no longer lazy.'));
      else if (!preloaded && !/high/i.test(first.fetchpriority || ''))
        issues.push(makeIssue('lcp-preload', 'low', pg.url,
          `LCP image not prioritized: ${first.src}`,
          `${pg.url} — first image has no fetchpriority="high" and no preload link`,
          'Prioritizing the hero image helps the browser paint the main content sooner.',
          `<link rel="preload" as="image" href="${first.src}" fetchpriority="high">\n<img src="${first.src}" fetchpriority="high" alt="${first.alt || '[real alt text]'}">`,
          ['Add fetchpriority="high" to the hero <img>.', 'Add the preload link in <head> (only for the true LCP image).'],
          'Re-run images analysis: LCP issue cleared.'));
    }
  }
  const summary = { images: rows.length,
    modernFormat: rows.filter(r => r.modern).length,
    oversized: rows.filter(r => r.oversized).length,
    lazy: rows.filter(r => r.lazy).length,
    withSrcset: rows.filter(r => r.srcset).length,
    missingDimensions: rows.filter(r => !r.declared.width || !r.declared.height).length,
    totalKnownBytes: rows.reduce((s, r) => s + (r.bytes || 0), 0) };
  summary.modernPct = rows.length ? Math.round(summary.modernFormat / rows.length * 100) : 100;
  return { kind: 'images', title: 'Image depth',
    health: healthOf(Math.max(rows.length, 1), issues), summary, images: rows,
    issues: sortIssues(issues),
    tables: [{ title: 'Images', headers: ['Page', 'Image', 'Format', 'KB', 'Intrinsic', 'Lazy', 'Srcset', 'Oversized'],
      rows: rows.map(r => [r.page, r.src, r.format, r.bytes ? Math.round(r.bytes / 1024) : '—',
        r.intrinsic ? `${r.intrinsic.width}x${r.intrinsic.height}` : '—',
        r.lazy ? 'yes' : 'no', r.srcset ? 'yes' : 'no', r.oversized ? 'YES' : '']) }] };
}

// ------------------------------------------------- #15 competitor compare
// Accepts Mendserp audit JSON (folder audit, --crawl, --ci clean JSON) for
// each side. Compares only what both reports actually measured — missing
// data is shown as "—", never guessed.
function summarizeAudit(report, label) {
  const r = report?.result || report || {};
  const pages = r.pages || [];
  const checks = [...pages.flatMap(p => p.checks || []), ...(r.siteChecks || r.checks || [])];
  const byId = {};
  for (const c of checks) {
    byId[c.id] = byId[c.id] || { pass: 0, total: 0 };
    byId[c.id].total++; if (c.status === 'pass') byId[c.id].pass++;
  }
  const checkPct = Object.fromEntries(Object.entries(byId)
    .map(([id, v]) => [id, Math.round(v.pass / v.total * 100)]));
  const schemaTypes = [...new Set(pages.flatMap(p => p.schemaTypes || []))];
  const words = pages.map(p => p.wordCount).filter(w => typeof w === 'number');
  return { label, target: r.target || label, score: r.score ?? null,
    pages: r.pageCount ?? pages.length,
    avgPageScore: pages.length ? Math.round(pages.reduce((s, p) => s + (p.score || 0), 0) / pages.length) : null,
    readiness: r.readiness || {}, engines: r.engines || {}, checkPct,
    schemaTypes, avgWords: words.length ? Math.round(words.reduce((a, b) => a + b, 0) / words.length) : null,
    crawl: r.crawl ? { health: r.crawl.health, ...r.crawl.summary } : null,
    critical: (r.critical || []).length };
}
export function compareCrawls(a, b, { labelA = 'You', labelB = 'Competitor' } = {}) {
  const A = summarizeAudit(a, labelA), B = summarizeAudit(b, labelB);
  const issues = [];
  const metric = (name, va, vb, unit = '') => ({ name, [labelA]: va, [labelB]: vb,
    delta: va != null && vb != null ? round1(va - vb) : null, unit });
  const metrics = [
    metric('Overall score', A.score, B.score, '/100'),
    metric('Pages audited', A.pages, B.pages),
    metric('Average page score', A.avgPageScore, B.avgPageScore, '/100'),
    metric('Critical warnings', A.critical, B.critical),
    metric('Average words/page', A.avgWords, B.avgWords),
    metric('Crawl health', A.crawl?.health ?? null, B.crawl?.health ?? null, '%'),
    metric('Indexable URLs', A.crawl?.indexable ?? null, B.crawl?.indexable ?? null),
    metric('Orphan pages', A.crawl?.orphans ?? null, B.crawl?.orphans ?? null),
  ];
  for (const k of new Set([...Object.keys(A.readiness), ...Object.keys(B.readiness)]))
    metrics.push(metric(k + ' readiness', A.readiness[k] ?? null, B.readiness[k] ?? null, '%'));
  const checkIds = [...new Set([...Object.keys(A.checkPct), ...Object.keys(B.checkPct)])].sort();
  const checkRows = checkIds.map(id => ({ id, [labelA]: A.checkPct[id] ?? null,
    [labelB]: B.checkPct[id] ?? null,
    delta: A.checkPct[id] != null && B.checkPct[id] != null ? A.checkPct[id] - B.checkPct[id] : null }));
  const gaps = checkRows.filter(r => r.delta != null && r.delta <= -20)
    .sort((x, y) => x.delta - y.delta);
  const wins = checkRows.filter(r => r.delta != null && r.delta >= 20)
    .sort((x, y) => y.delta - x.delta);
  for (const g of gaps.slice(0, 10))
    issues.push(makeIssue('competitor-gap', g.delta <= -50 ? 'high' : 'medium', labelA,
      `Behind ${labelB} on ${g.id}: ${g[labelA]}% vs ${g[labelB]}% of pages passing`,
      `${g.id} pass rate — ${labelA} ${g[labelA]}%, ${labelB} ${g[labelB]}% (delta ${g.delta} pts)`,
      'Checks a competitor passes everywhere and you fail are concrete, copyable wins — no guesswork about their strategy.',
      `Fix ${g.id} across your pages (see the audit report's Problem -> Solution for the exact snippet).`,
      [`Run: node scripts/audit.mjs <your-site> and find ${g.id}.`, 'Apply the solution snippet page by page (fix.mjs for auto-fixable checks).', 'Re-crawl both sites and re-compare.'],
      'Re-run: node scripts/intel.mjs compare you.json competitor.json — the gap shrinks.'));
  const schemaGap = B.schemaTypes.filter(t => !A.schemaTypes.includes(t));
  if (schemaGap.length)
    issues.push(makeIssue('competitor-schema-gap', 'medium', labelA,
      `${labelB} uses schema types you do not: ${schemaGap.join(', ')}`,
      `${labelA} schema: ${A.schemaTypes.join(', ') || 'none detected'}; ${labelB}: ${B.schemaTypes.join(', ')}`,
      'Schema types unlock rich results and help AI answers classify/cite content.',
      'Add the same types ONLY where they truthfully describe your pages (never copy their data).',
      ['Check which of your pages the type honestly fits.', 'Generate a skeleton: node scripts/intel.mjs fix-plan <dir>.', 'Fill with your real facts and validate.'],
      'Re-audit: schema-types check lists the new type.'));
  const health = A.score != null && B.score != null
    ? Math.max(0, Math.min(100, Math.round(50 + (A.score - B.score)))) : healthOf(1, issues);
  return { kind: 'compare', title: `Competitor compare: ${labelA} vs ${labelB}`,
    health, summary: { [`${labelA} score`]: A.score, [`${labelB} score`]: B.score,
      gaps: gaps.length, wins: wins.length },
    a: A, b: B, metrics, checks: checkRows, gaps, wins,
    issues: sortIssues(issues),
    tables: [
      { title: 'Head-to-head', headers: ['Metric', labelA, labelB, 'Delta (you − them)'],
        rows: metrics.map(m => [m.name, m[labelA] ?? '—', m[labelB] ?? '—',
          m.delta == null ? '—' : (m.delta > 0 ? '+' : '') + m.delta]) },
      { title: 'Check pass rates (% of pages)', headers: ['Check', labelA, labelB, 'Delta'],
        rows: checkRows.map(r => [r.id, r[labelA] ?? '—', r[labelB] ?? '—',
          r.delta == null ? '—' : (r.delta > 0 ? '+' : '') + r.delta]) }] };
}

// ------------------------------------------- #16 Search Console / Bing CSV
export function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v.trim() !== '')) rows.push(row);
  return rows;
}
const num = v => {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(/[,%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
// Normalizes GSC (Queries/Pages/Dates exports) and Bing Webmaster
// (Search Keywords / Pages) CSVs into {query,page,date,clicks,
// impressions,ctr,position}. CTR is stored as a fraction (0-1).
export function parseSearchCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { source: 'unknown', rows: [] };
  const header = rows[0].map(h => h.trim().toLowerCase());
  const col = (...names) => header.findIndex(h => names.some(n => h === n || h.includes(n)));
  const ci = {
    query: col('top queries', 'query', 'search keywords', 'keyword'),
    page: col('top pages', 'page', 'url', 'landing'),
    date: col('date'),
    clicks: col('clicks'),
    impressions: col('impressions'),
    ctr: col('ctr'),
    position: col('position', 'avg. position', 'average position'),
  };
  const source = header.some(h => h.includes('top queries') || h.includes('top pages'))
    ? 'google-search-console'
    : header.some(h => h.includes('keyword')) ? 'bing-webmaster' : 'search-csv';
  const out = [];
  for (const r of rows.slice(1)) {
    const get = i => i >= 0 ? (r[i] || '').trim() : '';
    let ctr = num(get(ci.ctr));
    if (ctr != null && (String(get(ci.ctr)).includes('%') || ctr > 1)) ctr = ctr / 100;
    const clicks = num(get(ci.clicks)), impressions = num(get(ci.impressions));
    if (ctr == null && clicks != null && impressions) ctr = clicks / impressions;
    const rec = { query: get(ci.query) || null, page: get(ci.page) || null,
      date: get(ci.date) || null, clicks, impressions, ctr,
      position: num(get(ci.position)) };
    if (rec.query || rec.page || rec.date) out.push(rec);
  }
  return { source, rows: out };
}
// Rough expected CTR by position (industry-average curve) — used only to
// spot under-performing snippets, labelled as an estimate in reports.
export const expectedCtr = pos => pos == null ? null
  : pos <= 1 ? 0.28 : pos <= 2 ? 0.15 : pos <= 3 ? 0.11 : pos <= 5 ? 0.07
  : pos <= 10 ? 0.035 : pos <= 20 ? 0.012 : 0.005;

export function analyzeSearch(rows, { previous = null, source = 'search-csv' } = {}) {
  const issues = [];
  const enriched = rows.map(r => {
    const exp = expectedCtr(r.position);
    const ctrGap = exp != null && r.ctr != null ? exp - r.ctr : null;
    const striking = r.position != null && r.position >= 4 && r.position <= 20;
    // Priority: impressions at stake x how winnable (striking distance)
    // x snippet headroom (CTR gap). Transparent, sortable, not a promise.
    const priority = Math.round((r.impressions || 0) *
      (striking ? 1 : r.position != null && r.position < 4 ? 0.4 : 0.15) *
      (1 + Math.max(0, ctrGap || 0) * 10));
    return { ...r, expectedCtr: exp, ctrGap: ctrGap == null ? null : round1(ctrGap * 1000) / 1000,
      strikingDistance: striking, priority,
      potentialClicks: ctrGap != null && ctrGap > 0 && r.impressions
        ? Math.round(ctrGap * r.impressions) : 0 };
  }).sort((a, b) => b.priority - a.priority);
  const striking = enriched.filter(r => r.strikingDistance);
  for (const r of striking.slice(0, 10)) {
    const name = r.query || r.page;
    issues.push(makeIssue('striking-distance', 'high', r.page || name,
      `Striking distance: "${name}" at position ${r.position} (${r.impressions ?? '?'} impressions)`,
      `${name} — position ${r.position}, clicks ${r.clicks ?? '?'}, impressions ${r.impressions ?? '?'}, CTR ${r.ctr != null ? round1(r.ctr * 100) + '%' : '?'}, priority ${r.priority}`,
      'Positions 4-20 are close enough that better content, internal links and a stronger snippet can plausibly move them onto page 1 / into AI answers.',
      'Improve the page for this exact query: direct answer up top, cover sub-questions, add internal links with descriptive anchors, tighten title/description.',
      ['Open the ranking page and check it answers the query in the first screen.', 'Add 2-3 internal links from related pages.', 'Rewrite title/description to match intent (no clickbait).', 'Wait 2-4 weeks, then re-export and compare.'],
      'Re-export Search Console/Bing CSV and re-run: node scripts/intel.mjs search new.csv --previous old.csv'));
  }
  for (const r of enriched.filter(x => x.potentialClicks >= 20 && !x.strikingDistance).slice(0, 5)) {
    const name = r.query || r.page;
    issues.push(makeIssue('ctr-gap', 'medium', r.page || name,
      `CTR below expected for position ${r.position}: "${name}" (~${r.potentialClicks} clicks/period at stake, estimate)`,
      `${name} — CTR ${round1((r.ctr || 0) * 100)}% vs ~${round1(r.expectedCtr * 100)}% typical at position ${r.position}, impressions ${r.impressions}`,
      'Ranking without clicks usually means the title/description does not match what searchers want.',
      'Rewrite title + meta description to state the concrete benefit/answer; add schema for rich results where truthful.',
      ['Compare your snippet with the pages above you.', 'Lead with the answer/benefit; keep title 10-60 chars, description 50-160.', 'Re-check CTR after 2-4 weeks.'],
      'Re-export and re-run the search analysis: CTR gap shrinks.'));
  }
  // Decay: previous period (same query/page keys) or date rows split in half.
  let decay = [];
  const keyOf = r => (r.query || '') + '|' + (r.page || '');
  if (previous?.length) {
    const prev = new Map(previous.map(r => [keyOf(r), r]));
    for (const r of enriched) {
      const p = prev.get(keyOf(r));
      if (!p || !p.clicks) continue;
      const change = (r.clicks - p.clicks) / p.clicks;
      if (change <= -0.25 && p.clicks >= 10)
        decay.push({ name: r.query || r.page, page: r.page, clicksBefore: p.clicks,
          clicksNow: r.clicks, changePct: Math.round(change * 100),
          positionBefore: p.position, positionNow: r.position });
    }
  } else if (rows.some(r => r.date)) {
    const dated = rows.filter(r => r.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const half = Math.floor(dated.length / 2);
    if (half >= 3) {
      const sum = list => list.reduce((s, r) => s + (r.clicks || 0), 0);
      const before = sum(dated.slice(0, half)), now = sum(dated.slice(half));
      if (before >= 10 && (now - before) / before <= -0.25)
        decay.push({ name: '(whole export, date rows)', page: null, clicksBefore: before,
          clicksNow: now, changePct: Math.round((now - before) / before * 100),
          positionBefore: null, positionNow: null });
    }
  }
  decay.sort((a, b) => a.changePct - b.changePct);
  for (const d of decay.slice(0, 10))
    issues.push(makeIssue('content-decay', 'high', d.page || d.name,
      `Decaying: "${d.name}" clicks ${d.clicksBefore} -> ${d.clicksNow} (${d.changePct}%)`,
      `${d.name} — clicks ${d.clicksBefore} -> ${d.clicksNow}${d.positionBefore != null ? `, position ${d.positionBefore} -> ${d.positionNow}` : ''}`,
      'Falling clicks usually mean stale content, a stronger competitor, or a technical regression — all fixable once spotted.',
      'Refresh the page: update facts/dates, expand thin sections, fix internal links, check it is still indexable.',
      ['Audit the page (node scripts/audit.mjs) for regressions: noindex, canonical, broken links.', 'Update outdated facts and add the direct answer up top.', 'Add internal links; request re-indexing in Search Console/Bing.'],
      'Re-export next period and re-run with --previous: decay stops.'));
  const summary = { source, rows: rows.length,
    clicks: rows.reduce((s, r) => s + (r.clicks || 0), 0),
    impressions: rows.reduce((s, r) => s + (r.impressions || 0), 0),
    strikingDistance: striking.length, decaying: decay.length,
    potentialClicks: enriched.reduce((s, r) => s + r.potentialClicks, 0) };
  summary.avgCtr = summary.impressions ? round1(summary.clicks / summary.impressions * 100) : null;
  return { kind: 'search', title: 'Search performance (GSC/Bing CSV)',
    health: healthOf(Math.max(rows.length, 1), issues), summary,
    rows: enriched, strikingDistance: striking, decay,
    issues: sortIssues(issues),
    tables: [{ title: 'Priority list (impressions x winnability x CTR headroom)',
      headers: ['Query / Page', 'Clicks', 'Impr.', 'CTR', 'Pos.', 'Striking', 'Priority'],
      rows: enriched.slice(0, 30).map(r => [r.query || r.page || r.date, r.clicks ?? '—',
        r.impressions ?? '—', r.ctr != null ? round1(r.ctr * 100) + '%' : '—',
        r.position ?? '—', r.strikingDistance ? 'YES' : '', r.priority]) }] };
}

// ------------------------------------------------- #5 framework-aware fix
export function detectFramework(fileNames = [], packageJson = null) {
  const names = fileNames.map(f => f.replace(/\\/g, '/'));
  const has = re => names.some(n => re.test(n));
  const deps = { ...(packageJson?.dependencies || {}), ...(packageJson?.devDependencies || {}) };
  if (deps.next || has(/(^|\/)next\.config\./) || has(/(^|\/)app\/.*page\.(tsx|jsx|ts|js)$/)) return 'next';
  if (deps.astro || has(/(^|\/)astro\.config\./)) return 'astro';
  if (has(/wp-config\.php$/) || has(/wp-content\//) || has(/(^|\/)style\.css$/) && has(/\.php$/)) return 'wordpress';
  if (has(/\.liquid$/) || has(/config\/settings_schema\.json$/)) return 'shopify';
  if (has(/(^|\/)(hugo|config)\.(toml|yaml|yml)$/) && has(/(^|\/)content\//)) return 'hugo';
  if (deps.nuxt) return 'nuxt';
  return 'static';
}
const jsStr = s => JSON.stringify(String(s ?? ''));
// Metadata built ONLY from facts already on the page. Missing description
// stays a MANUAL placeholder — never invented.
function pageMeta(pg) {
  return { url: pg.url, title: pg.title || null, description: pg.description || null,
    canonical: pg.canonical || null, ogImage: pg.ogImage || null };
}
export function frameworkFiles(framework, pages, { base = null } = {}) {
  const metas = pages.map(pageMeta);
  const files = [];
  const origin = base ? base.replace(/\/$/, '') : 'https://example.com';
  if (framework === 'next') {
    const entries = metas.map(m => `  ${jsStr(m.url)}: {\n    title: ${m.title ? jsStr(m.title) : 'undefined /* MANUAL: write a title */'},\n` +
      `    description: ${m.description ? jsStr(m.description) : 'undefined /* MANUAL: write a meta description — Mendserp will not invent one */'},\n` +
      `    alternates: { canonical: ${jsStr(m.canonical || origin + m.url)} },\n` +
      `    openGraph: { title: ${m.title ? jsStr(m.title) : 'undefined'}, description: ${m.description ? jsStr(m.description) : 'undefined'}, url: ${jsStr(origin + m.url)}, type: 'website'${m.ogImage ? `, images: [${jsStr(m.ogImage)}]` : ''} },\n  }`).join(',\n');
    files.push({ path: 'mendserp-fixes/next-metadata.ts', why: 'Next.js App Router Metadata objects per route, from your existing titles/descriptions.',
      content: `// Generated by Mendserp v${INTEL_VERSION} — review before use. Dry-run plan only;\n// nothing was merged into your app. Copy each entry into that route's\n// page.tsx/layout.tsx as:  export const metadata: Metadata = pageMetadata['/route']\n// (or export async function generateMetadata() returning it).\nimport type { Metadata } from 'next';\n\nexport const pageMetadata: Record<string, Metadata> = {\n${entries}\n};\n` });
    files.push({ path: 'mendserp-fixes/next-README.md', why: 'How to apply the Next.js metadata safely.',
      content: `# Next.js metadata — apply steps\n\n1. Open \`next-metadata.ts\` and fill every MANUAL placeholder with real copy.\n2. In each route's \`page.tsx\` (App Router) add:\n   \`\`\`ts\n   import type { Metadata } from 'next';\n   import { pageMetadata } from './mendserp-metadata'; // adjust path\n   export const metadata: Metadata = pageMetadata['/your-route'];\n   \`\`\`\n   Pages Router instead: render the same fields with \`next/head\`.\n3. Set \`metadataBase: new URL('${origin}')\` in the root layout so relative OG images resolve.\n4. Build, view-source, and re-audit the deployed site.\n\nMendserp never auto-merges: you review, you paste, you deploy.\n` });
  } else if (framework === 'astro') {
    const entries = metas.map(m => `  ${jsStr(m.url)}: { title: ${m.title ? jsStr(m.title) : 'undefined /* MANUAL */'}, description: ${m.description ? jsStr(m.description) : 'undefined /* MANUAL: write one */'}, canonical: ${jsStr(m.canonical || origin + m.url)} }`).join(',\n');
    files.push({ path: 'mendserp-fixes/astro-seo.ts', why: 'Astro per-page SEO props for your layout component.',
      content: `// Generated by Mendserp v${INTEL_VERSION} — review before use.\n// In each .astro page:  const seo = pageSeo[Astro.url.pathname];\n// Pass to your layout:  <Layout title={seo.title} description={seo.description} canonical={seo.canonical}>\n// Layout <head> should render title, meta description, canonical,\n// og:title/description/url/type and twitter:card from those props.\nexport const pageSeo: Record<string, { title?: string; description?: string; canonical: string }> = {\n${entries}\n};\n` });
  } else if (framework === 'wordpress') {
    const csvCell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = metas.map(m => [m.url, m.title || '', m.description || '', '',
      m.canonical || origin + m.url].map(csvCell).join(','));
    files.push({ path: 'mendserp-fixes/wordpress-yoast-rankmath.csv',
      why: 'Field map for Yoast SEO / Rank Math: URL, SEO title, meta description, focus keyphrase (MANUAL), canonical.',
      content: 'url,seo_title,meta_description,focus_keyphrase_MANUAL,canonical\n' + rows.join('\n') + '\n' });
    files.push({ path: 'mendserp-fixes/wordpress-README.md', why: 'Where each field goes in Yoast and Rank Math.',
      content: `# WordPress (Yoast / Rank Math) — apply steps\n\nMendserp does not write to your WordPress database. Use the CSV as the plan:\n\n| CSV column | Yoast SEO | Rank Math |\n|---|---|---|\n| seo_title | Post editor → Yoast SEO → SEO title | Rank Math → Edit Snippet → Title |\n| meta_description | Yoast SEO → Meta description | Edit Snippet → Description |\n| focus_keyphrase_MANUAL | Yoast → Focus keyphrase | Rank Math → Focus Keyword |\n| canonical | Yoast → Advanced → Canonical URL | Rank Math → Advanced → Canonical URL |\n\n1. Fill focus keyphrases yourself (one real query per page — never invented).\n2. Paste title/description per page, or bulk-import with your SEO plugin's importer / WP All Import mapping the columns above to postmeta (\`_yoast_wpseo_title\`, \`_yoast_wpseo_metadesc\`, \`rank_math_title\`, \`rank_math_description\`).\n3. Redirects: import \`redirects-wordpress.csv\` (if generated) via Redirection plugin → Tools → Import.\n4. Clear cache, view-source, re-audit.\n` });
  } else if (framework === 'shopify') {
    files.push({ path: 'mendserp-fixes/shopify-seo.liquid', why: 'Shopify theme snippet using native title/description objects — no invented copy.',
      content: `{% comment %} Generated by Mendserp v${INTEL_VERSION} — review before use.
  Paste inside <head> in layout/theme.liquid, replacing duplicate
  title/description/canonical tags. Shopify already outputs canonical_url;
  keep exactly one of each tag. Per-product/page copy is edited in
  Admin -> Products/Pages -> Search engine listing, or via metafields
  (seo.title / seo.description) read below when present. {% endcomment %}
<title>{{ page_title }}{% if current_tags %} — tagged {{ current_tags | join: ', ' }}{% endif %}{% if current_page != 1 %} — Page {{ current_page }}{% endif %}{% unless page_title contains shop.name %} — {{ shop.name }}{% endunless %}</title>
{% if page_description %}<meta name="description" content="{{ page_description | escape }}">{% endif %}
<link rel="canonical" href="{{ canonical_url }}">
<meta property="og:title" content="{{ page_title | escape }}">
{% if page_description %}<meta property="og:description" content="{{ page_description | escape }}">{% endif %}
<meta property="og:url" content="{{ canonical_url }}">
<meta property="og:type" content="{% if template contains 'product' %}product{% elsif template contains 'article' %}article{% else %}website{% endif %}">
{% if page_image %}<meta property="og:image" content="https:{{ page_image | image_url: width: 1200 }}">{% endif %}
<meta name="twitter:card" content="summary_large_image">
` });
  } else if (framework === 'hugo') {
    const blocks = metas.map(m => `# ${m.url}\ntitle = ${jsStr(m.title || 'MANUAL: write a title')}\n` +
      (m.description ? `description = ${jsStr(m.description)}\n` : '# description = "MANUAL: write a meta description"\n') +
      (m.canonical ? `# canonical override (custom param): canonical = ${jsStr(m.canonical)}\n` : '')).join('\n');
    files.push({ path: 'mendserp-fixes/hugo-front-matter.toml', why: 'Hugo front-matter title/description per page (paste into each content file).',
      content: `# Generated by Mendserp v${INTEL_VERSION} — review before use.\n# Paste each block into that page's front matter (between +++ lines).\n# Your baseof/head partial should render .Title, .Description (fallback\n# .Site.Params.description), .Permalink as canonical, and Hugo's internal\n# opengraph/twitter_cards templates or equivalent tags.\n\n${blocks}` });
  } else {
    files.push({ path: 'mendserp-fixes/static-README.md', why: 'Static site: fix.mjs applies head fixes directly (dry-run first).',
      content: `# Static site fixes\n\nRun the deterministic fixer (dry-run shows the diff, --write applies):\n\n\`\`\`bash\nnode scripts/fix.mjs <your-site-folder> --base ${origin}\nnode scripts/fix.mjs <your-site-folder> --base ${origin} --write\n\`\`\`\n\nIt adds canonical/OG/Twitter/viewport/lang, image width/height measured\nfrom your local files, and generates robots.txt/sitemap.xml/llms.txt when\nmissing. It never overwrites existing files and never invents copy.\n` });
  }
  return files;
}

// Redirect map in every common format. Pairs: [{from,to,status?}] — only
// pairs the user supplied or that were observed (broken/duplicate pages);
// Mendserp never guesses a target.
export function redirectFiles(pairs) {
  const clean = pairs.filter(p => p.from && p.to && p.from !== p.to)
    .map(p => ({ from: p.from, to: p.to, status: p.status || 301 }));
  if (!clean.length) return [];
  const pathOf = u => { try { return new URL(u, 'https://mendserp.local').pathname; } catch { return u; } };
  return [
    { path: 'mendserp-fixes/redirects-netlify.txt', why: 'Netlify/Vercel-style _redirects (rename to _redirects in your publish folder).',
      content: clean.map(p => `${pathOf(p.from)}  ${p.to}  ${p.status}`).join('\n') + '\n' },
    { path: 'mendserp-fixes/redirects-apache.txt', why: 'Apache .htaccess Redirect rules.',
      content: clean.map(p => `Redirect ${p.status} ${pathOf(p.from)} ${p.to}`).join('\n') + '\n' },
    { path: 'mendserp-fixes/redirects-nginx.txt', why: 'Nginx location rules.',
      content: clean.map(p => `location = ${pathOf(p.from)} { return ${p.status} ${p.to}; }`).join('\n') + '\n' },
    { path: 'mendserp-fixes/redirects-next.js', why: 'Next.js redirects() for next.config.',
      content: `// Add to next.config: async redirects() { return redirects; }\nexport const redirects = [\n` +
        clean.map(p => `  { source: ${jsStr(pathOf(p.from))}, destination: ${jsStr(p.to)}, permanent: ${p.status === 301 || p.status === 308} },`).join('\n') + '\n];\n' },
    { path: 'mendserp-fixes/redirects-wordpress.csv', why: 'WordPress Redirection plugin import (source,target,code).',
      content: 'source,target,code\n' + clean.map(p => `${pathOf(p.from)},${p.to},${p.status}`).join('\n') + '\n' },
  ];
}
export function parseRedirectCsv(text) {
  return parseCsv(text).filter(r => r.length >= 2 && !/^(from|source|old)/i.test(r[0].trim()))
    .map(r => ({ from: r[0].trim(), to: r[1].trim(), status: num(r[2]) || 301 }))
    .filter(p => p.from && p.to);
}

// Schema generation from existing facts only + validation against the
// required-field table shared with the crawler's deep schema check.
export function generateSchema(pg, { base = null, siteName = null } = {}) {
  const url = /^https?:\/\//i.test(pg.url) ? pg.url
    : (base ? base.replace(/\/$/, '') + (pg.url.startsWith('/') ? pg.url : '/' + pg.url) : pg.url);
  const isArticle = !!(pg.author || pg.datePublished);
  const node = { '@type': isArticle ? 'Article' : 'WebPage',
    ...(pg.title ? { headline: pg.title, name: pg.title } : {}),
    ...(pg.description ? { description: pg.description } : {}),
    url, ...(pg.lang ? { inLanguage: pg.lang } : {}),
    ...(pg.ogImage ? { image: pg.ogImage } : {}),
    ...(pg.datePublished ? { datePublished: pg.datePublished } : {}),
    ...(pg.dateModified ? { dateModified: pg.dateModified } : {}),
    ...(pg.author ? { author: { '@type': 'Person', name: pg.author } } : {}) };
  const graph = [node];
  if (siteName) graph.push({ '@type': 'WebSite', name: siteName,
    url: base ? base.replace(/\/$/, '') + '/' : url });
  const crumbs = nodeId(pg.url, pg.url).split('/').filter(Boolean);
  if (crumbs.length) graph.push({ '@type': 'BreadcrumbList', itemListElement:
    [{ '@type': 'ListItem', position: 1, name: 'Home', item: base ? base.replace(/\/$/, '') + '/' : '/' },
     ...crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 2,
       name: c.replace(/[-_]/g, ' '),
       item: (base ? base.replace(/\/$/, '') : '') + '/' + crumbs.slice(0, i + 1).join('/') }))] });
  return { '@context': 'https://schema.org', '@graph': graph };
}
export function validateSchemaObject(obj) {
  const issues = [];
  const visit = x => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(visit);
    const types = [].concat(x['@type'] || []);
    for (const t of types) {
      const required = SCHEMA_REQUIRED[t];
      if (required) for (const field of required)
        if (x[field] == null || x[field] === '')
          issues.push({ type: t, field, message: `${t} is missing required field "${field}" — add the true value or remove the type` });
    }
    for (const v of Object.values(x)) visit(v);
  };
  visit(obj);
  return issues;
}

// Internal-link suggestions: orphan/deep/low-inlink targets get source
// pages ranked by shared topic tokens; anchor = target's own title/H1.
export function linkSuggestions(pages, graph, { max = 30 } = {}) {
  const byId = new Map(pages.map(pg => [nodeId(pg.url, pg.url), pg]));
  const topic = new Map(pages.map(pg => [nodeId(pg.url, pg.url),
    tokenSet([pg.title || '', ...(pg.h1 || []), pg.description || ''].join(' '))]));
  const targets = graph.nodes.filter(n => n.orphan || n.inlinks <= 1 || (n.depth ?? 99) >= 4);
  const out = [];
  for (const t of targets) {
    const target = byId.get(t.id);
    if (!target) continue;
    const sources = graph.nodes.filter(n => n.id !== t.id && !n.outTo.includes(t.id))
      .map(n => ({ id: n.id, depth: n.depth ?? 99, linkScore: n.linkScore,
        overlap: jaccard(topic.get(n.id) || new Set(), topic.get(t.id) || new Set()) }))
      .sort((a, b) => b.overlap - a.overlap || a.depth - b.depth || b.linkScore - a.linkScore)
      .slice(0, 3);
    for (const s of sources)
      out.push({ from: s.id, to: t.id,
        anchor: (target.h1?.[0] || target.title || t.id).slice(0, 80),
        reason: t.orphan ? 'orphan page' : t.inlinks <= 1 ? `only ${t.inlinks} inlink(s)` : `depth ${t.depth}`,
        topicOverlap: round1(s.overlap * 100),
        snippet: `<a href="${t.id}">${escapeHtml((target.h1?.[0] || target.title || t.id).slice(0, 80))}</a>` });
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}

export function frameworkFixPlan(pages, { framework = 'static', base = null,
  redirects = [], graph = null } = {}) {
  const issues = [];
  const files = [...frameworkFiles(framework, pages, { base }), ...redirectFiles(redirects)];
  const suggestions = graph ? linkSuggestions(pages, graph) : [];
  if (suggestions.length)
    files.push({ path: 'mendserp-fixes/internal-link-suggestions.md',
      why: 'Where to add internal links for orphan/deep/weak pages (anchor = target title/H1).',
      content: `# Internal-link suggestions\n\nAdd each link inside real content on the source page. ` +
        `Review anchor wording so it reads naturally in its sentence.\n\n` +
        suggestions.map(s => `- **${s.from}** -> **${s.to}** (${s.reason}, topic overlap ${s.topicOverlap}%)\n  \`${s.snippet}\``).join('\n') + '\n' });
  const home = pages.find(p => nodeId(p.url, p.url) === '/') || pages[0];
  if (home) {
    const schema = generateSchema(home, { base, siteName: home.title || null });
    const problems = validateSchemaObject(schema);
    files.push({ path: 'mendserp-fixes/suggested-schema.json',
      why: 'Schema.org skeleton from existing page facts only — review, then embed yourself.',
      content: JSON.stringify(schema, null, 2) + '\n' });
    for (const p of problems)
      issues.push(makeIssue('schema-missing-field', 'medium', home.url,
        p.message, `${home.url} suggested schema: ${p.type}.${p.field} missing (not present on the page)`,
        'Rich results require these fields; Mendserp will not invent values for them.',
        `MANUAL: add the true "${p.field}" value to the ${p.type} node, or drop that type.`,
        ['Open mendserp-fixes/suggested-schema.json.', `Fill "${p.field}" with the real value.`, 'Validate in Google Rich Results Test / Schema Markup Validator.'],
        'Re-run fix-plan: no schema-missing-field issue.'));
  }
  for (const pg of pages)
    if (!pg.description)
      issues.push(makeIssue('manual-meta-description', 'medium', pg.url,
        `MANUAL: ${pg.url} has no meta description`,
        `${pg.url} — description missing; framework plan left a MANUAL placeholder`,
        'The description is your search-result ad copy; only you can write it truthfully.',
        'Write 50-160 characters stating what the page offers.',
        ['Open the generated framework file.', 'Replace the MANUAL placeholder for this page.', 'Deploy and re-audit.'],
        'Re-audit: meta-description passes.'));
  const summary = { framework, pages: pages.length, files: files.length,
    redirects: redirects.length, linkSuggestions: suggestions.length,
    manualItems: issues.length };
  return { kind: 'fix-plan', title: `Framework fix plan (${framework})`,
    health: healthOf(Math.max(pages.length, 1), issues), summary,
    files, suggestions, issues: sortIssues(issues),
    tables: [{ title: 'Planned files (dry-run — nothing written without --write)',
      headers: ['File', 'Why'], rows: files.map(f => [f.path, f.why]) }] };
}

// ------------------------------------------------------------- renderers
const csvCell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
export function renderIntelCsv(result) {
  const head = 'section,check,severity,page,problem,evidence,why,exact_solution,beginner_steps,code_example,code_language,solution,steps,verify';
  const rows = (result.issues || []).map(i => { enrichIssueGuide(i); return [result.kind, i.id, i.severity, i.page,
    i.problem, i.evidence, i.why, i.exactSolution,
    i.beginnerSteps.map((s,n)=>`${n+1}. ${s}`).join('\n'), i.codeExample.code, i.codeExample.language,
    i.solution, i.beginnerSteps.map((s,n)=>`${n+1}. ${s}`).join('\n'), i.verify].map(csvCell).join(','); });
  return [head, ...rows].join('\n') + '\n';
}
function issueMarkdown(i) {
  enrichIssueGuide(i);
  return `### ${i.severity === 'critical' ? '🔴' : i.severity === 'high' ? '🟠' : '🟡'} ${i.id} — \`${i.page}\`\n\n` +
    `- **Problem:** ${i.problem}\n- **Evidence:** ${i.evidence}\n- **Why:** ${i.why}\n` +
    `- **Exact Solution:** ${i.exactSolution}\n- **Code example:**\n\n\`\`\`${i.codeExample.language}\n${i.codeExample.code}\n\`\`\`\n` +
    `- **A-to-Z beginner steps:**\n${i.beginnerSteps.map((s, n) => `  ${n + 1}. ${s}`).join('\n')}\n- **Verify:** ${i.verify}`;
}
export function renderIntelMarkdown(result, target = '') {
  const pct = Object.entries(result.summary || {})
    .filter(([k, v]) => typeof v === 'number' && /pct|quality|health|score/i.test(k));
  const bars = [`${'Health'.padEnd(22)} ${progressBar(result.health)}`,
    ...pct.map(([k, v]) => `${k.padEnd(22).slice(0, 22)} ${progressBar(Math.max(0, Math.min(100, v)))}`)];
  const summaryLines = Object.entries(result.summary || {})
    .map(([k, v]) => `- ${k}: **${v}**`).join('\n');
  const tables = (result.tables || []).map(t =>
    `### ${t.title}\n\n| ${t.headers.join(' | ')} |\n|${t.headers.map(() => '---').join('|')}|\n` +
    t.rows.slice(0, 100).map(r => '| ' + r.map(c => String(c ?? '').replace(/\|/g, '\\|')).join(' | ') + ' |').join('\n') +
    (t.rows.length > 100 ? `\n\n_Showing 100 of ${t.rows.length} rows; JSON/CSV contain every one._` : '')).join('\n\n');
  const issues = result.issues?.length ? result.issues.map(issueMarkdown).join('\n\n')
    : 'No issues found. 🎉';
  return `# Mendserp ${result.title}${target ? ` — ${target}` : ''}\n\n` +
    `## Visual summary\n\n\`\`\`text\n${bars.join('\n')}\n\`\`\`\n\n${summaryLines}\n\n` +
    (tables ? tables + '\n\n' : '') +
    `## Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify\n\n${issues}\n\n` +
    `## Proof trace\n\nEvery issue above names its page and the exact observed value; ` +
    `the JSON report carries the same trace as \`proof\` (page → observed → exact change → verify) ` +
    `and the CSV report has one row per issue. A checklist result, not a ranking guarantee.\n`;
}
export function renderIntelHtmlSection(result, target = '') {
  const summary = Object.entries(result.summary || {})
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td><strong>${escapeHtml(v)}</strong></td></tr>`).join('');
  const tables = (result.tables || []).map(t =>
    `<h2>${escapeHtml(t.title)}</h2><table><thead><tr>${t.headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>` +
    `<tbody>${t.rows.slice(0, 100).map(r => '<tr>' + r.map(c => `<td>${escapeHtml(c ?? '')}</td>`).join('') + '</tr>').join('')}</tbody></table>`).join('');
  const issues = result.issues?.length ? result.issues.map(i => { enrichIssueGuide(i); return `<div class="card"><h3>${escapeHtml(i.id)} — <code>${escapeHtml(i.page)}</code></h3>` +
    `<p><strong>Problem:</strong> ${escapeHtml(i.problem)}<br><span class="muted">Evidence: ${escapeHtml(i.evidence)}</span><br>` +
    `<span class="muted">Why: ${escapeHtml(i.why)}</span><br><strong>Exact Solution:</strong> ${escapeHtml(i.exactSolution)}</p>` +
    `<strong>Code example:</strong><pre><code>${escapeHtml(i.codeExample.code)}</code></pre>` +
    `<strong>A-to-Z beginner steps:</strong><ol>${i.beginnerSteps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>` +
    `<p><strong>Verify:</strong> ${escapeHtml(i.verify)}</p></div>`; }).join('')
    : '<p>No issues found. 🎉</p>';
  return `<h1>Mendserp ${escapeHtml(result.title)}${target ? ` — ${escapeHtml(target)}` : ''}</h1>` +
    `<h2>Visual summary</h2><p>Health: <strong>${result.health}%</strong></p>` +
    `<div class="bar"><i style="width:${result.health}%"></i></div>` +
    `<table><tbody>${summary}</tbody></table>${tables}` +
    `<h2>Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify</h2>${issues}` +
    `<p class="muted">Proof trace: every issue names its page and observed value; JSON carries it as <code>proof</code>, CSV as one row per issue. ` +
    `Generated by Mendserp v${INTEL_VERSION} — a checklist result, not a ranking guarantee.</p>`;
}
export function renderIntelHtml(result, target = '') {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Mendserp ${escapeHtml(result.title)}</title><style>` +
    `body{font-family:system-ui,sans-serif;margin:24px;max-width:980px;background:#14101f;color:#f5f4fc}` +
    `@media(prefers-color-scheme:light){body{background:#faf9ff;color:#1e023f}}` +
    `table{border-collapse:collapse;width:100%;margin:12px 0}td,th{border:1px solid #6d5bd055;padding:6px 8px;text-align:left;font-size:14px}` +
    `.card{border:1px solid #6d5bd055;border-radius:10px;padding:14px;margin:12px 0}pre{overflow:auto;background:#0003;padding:10px;border-radius:8px}` +
    `.muted{opacity:.75}.bar{height:14px;background:#6d5bd033;border-radius:7px;overflow:hidden}.bar i{display:block;height:100%;background:#6d5bd0}</style></head><body>` +
    renderIntelHtmlSection(result, target) + `</body></html>\n`;
}
// Combined "all" result: graph + content + images + fix plan in one report.
export function combineIntel(parts) {
  const issues = sortIssues(parts.flatMap(p => p.issues || []));
  return { kind: 'all', title: 'Graph + Fix intelligence (all)',
    health: Math.round(parts.reduce((s, p) => s + p.health, 0) / Math.max(parts.length, 1)),
    summary: Object.fromEntries(parts.map(p => [`${p.kind} health`, p.health])),
    parts: Object.fromEntries(parts.map(p => [p.kind, p])),
    issues, tables: parts.flatMap(p => p.tables || []) };
}
