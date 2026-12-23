// Mendserp v1.4 content + keyword suggestions (original implementation).
//
// Answers, from the site's OWN pages: what problems does each page have,
// which topics/keywords is the site already about, and which content is
// worth writing or expanding next — with the evidence for every line.
//
// Honesty rules (never break):
//   - NO invented search volume, difficulty, CPC or ranking data. This
//     module has no keyword database; demand is labelled "not measured"
//     unless the user supplies their own Search Console / Bing CSV, in
//     which case only their real impressions/clicks/position are shown.
//   - Priority is a relative, evidence-based ordering INSIDE this site
//     (how strongly the site's own titles/headings/anchors support a
//     phrase, plus real impressions when supplied) — not market demand.
//   - Content ideas are working titles built from topics already on the
//     site; the facts inside them stay MANUAL (the owner writes truth).
import { enrichIssueGuide } from './guide.mjs';
import { STOPWORDS, tokens, entitiesOf, nodeId } from './intel.mjs';

const GENERIC = new Set(['home', 'page', 'website', 'site', 'click', 'read',
  'more', 'learn', 'welcome', 'official', 'online', 'best', 'top', 'new',
  'free', 'get', 'use', 'using', 'guide', 'complete', 'ultimate', 'easy',
  'simple', '2024', '2025', '2026', '2027']);
const EDGE_STOP = new Set(['every','each','single','same','other','another','first','one','two','all','any','own','real','sure','way','thing','things','lot','bit','part','kind','type']);
const round1 = n => Math.round(n * 10) / 10;
const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
function makeIssue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem,
      exactChange: solution, why, verify } });
}

// Search intent from the phrase itself — a label, not a demand claim.
export function intentOf(phrase) {
  const p = ` ${String(phrase || '').toLowerCase()} `;
  if (/\b(near me|nearby|in [a-z]+|location|address|directions)\b/.test(p) &&
      /\b(near|location|address|directions|shop|store|service|repair|restaurant|hotel|clinic)\b/.test(p))
    return 'local';
  if (/\b(buy|price|pricing|cost|order|shop|discount|coupon|deal|cheap|for sale|hire|book|booking|subscribe|download)\b/.test(p))
    return 'transactional';
  if (/\b(best|vs|versus|review|reviews|compare|comparison|alternative|alternatives|top \d+)\b/.test(p))
    return 'commercial';
  if (/^(how|what|why|when|where|which|who|can|does|is)\b/.test(p.trim()) ||
      /\b(how to|what is|guide|tutorial|tips|examples|meaning|definition)\b/.test(p))
    return 'informational';
  return 'topical';
}

// Ordered word list for phrase mining (keeps stopwords so phrases read
// naturally; edges are trimmed later).
const wordsOf = text => (String(text || '').toLowerCase()
  .match(/[a-z0-9][a-z0-9'-]*/g) || []).map(w => w.replace(/^-+|-+$/g, ''))
  .filter(w => w.length > 1);
function phrasesFrom(text, maxN = 4) {
  const w = wordsOf(text), out = [];
  for (let n = 2; n <= maxN; n++)
    for (let i = 0; i + n <= w.length; i++) {
      const slice = w.slice(i, i + n);
      if (STOPWORDS.has(slice[0]) || STOPWORDS.has(slice[n - 1]) ||
        EDGE_STOP.has(slice[0]) || EDGE_STOP.has(slice[n - 1])) continue;
      const content = slice.filter(x => !STOPWORDS.has(x) && !GENERIC.has(x));
      if (content.length < 2) continue;
      if (slice.every(x => /^\d+$/.test(x))) continue;
      out.push(slice.join(' '));
    }
  return out;
}
const slugText = url => {
  try {
    const path = /^https?:\/\//i.test(url) ? new URL(url).pathname : String(url || '');
    return decodeURIComponent(path).replace(/[-_/]+/g, ' ')
      .replace(/\.(html?|php|aspx?)$/i, '');
  } catch { return ''; }
};

export function analyzeKeywordSuggestions(pages, { searchRows = [], searchSource = null,
  maxSuggestions = 30 } = {}) {
  const issues = [];
  // ---- mine candidate phrases with weighted evidence per page
  const cand = new Map(); // phrase -> {score, pages:Set, sources:{}, occurrences}
  const add = (phrase, weight, pageUrl, source) => {
    let c = cand.get(phrase);
    if (!c) { c = { phrase, score: 0, pages: new Set(), sources: {}, occurrences: 0 }; cand.set(phrase, c); }
    c.score += weight; c.pages.add(pageUrl); c.occurrences++;
    c.sources[source] = (c.sources[source] || 0) + 1;
  };
  const pagePhrases = new Map(); // url -> Map phrase->score (for primary pick)
  for (const pg of pages) {
    const mine = new Map();
    const feed = (text, weight, source) => {
      for (const ph of phrasesFrom(text)) {
        add(ph, weight, pg.url, source);
        mine.set(ph, (mine.get(ph) || 0) + weight);
      }
    };
    feed(pg.title, 5, 'title');
    for (const h of pg.h1 || []) feed(h, 5, 'h1');
    for (const h of pg.headings || []) if (h.level > 1) // h1 already fed above
      feed(h.text, h.level <= 2 ? 3 : 2, `h${h.level}`);
    feed(slugText(pg.url), 3, 'url');
    for (const a of pg.anchors || []) feed(a.text, 2, 'anchor');
    feed(pg.description, 1, 'description');
    pagePhrases.set(pg.url, mine);
  }
  // Body term frequency (single topics) — capped so boilerplate cannot win.
  const termDf = new Map(), termTf = new Map();
  for (const pg of pages) {
    const seen = new Set();
    for (const t of tokens(pg.text)) {
      if (GENERIC.has(t) || EDGE_STOP.has(t)) continue;
      termTf.set(t, (termTf.get(t) || 0) + 1); seen.add(t);
    }
    for (const t of seen) termDf.set(t, (termDf.get(t) || 0) + 1);
  }
  const topics = [...termTf.entries()]
    .map(([term, tf]) => ({ term, mentions: tf, pages: termDf.get(term) || 0,
      score: round1(Math.min(tf, 60) * (1 + Math.log2(1 + (termDf.get(term) || 0)))) }))
    .filter(t => t.mentions >= 3)
    .sort((a, b) => b.score - a.score).slice(0, 20);

  // ---- rank phrases; drop sub-phrases fully covered by a stronger longer one
  let ranked = [...cand.values()]
    .map(c => ({ ...c, pages: [...c.pages],
      evidenceScore: round1(c.score * (1 + Math.log2(c.pages.size))) }))
    .sort((a, b) => b.evidenceScore - a.evidenceScore || b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase));
  // Phrases seen only once in a meta description are weak evidence.
  ranked = ranked.filter(c => c.pages.length > 1 ||
    Object.keys(c.sources).some(src => src !== 'description'));
  ranked = ranked.filter((c, i) => !ranked.slice(0, i).some(k =>
    k.phrase.includes(c.phrase) && k.evidenceScore >= c.evidenceScore * 0.8 &&
    c.pages.every(u => k.pages.includes(u))));
  const topScore = ranked[0]?.evidenceScore || 1;

  // ---- real search data (user's own export only; never invented)
  const searchByQuery = new Map();
  for (const r of searchRows || []) {
    if (!r.query) continue;
    const key = r.query.toLowerCase().trim();
    const cur = searchByQuery.get(key) || { query: key, clicks: 0, impressions: 0,
      position: null, page: r.page || null };
    cur.clicks += r.clicks || 0; cur.impressions += r.impressions || 0;
    if (r.position != null)
      cur.position = cur.position == null ? r.position
        : Math.min(cur.position, r.position);
    if (!cur.page && r.page) cur.page = r.page;
    searchByQuery.set(key, cur);
  }
  const suggestions = ranked.slice(0, maxSuggestions).map(c => {
    const real = searchByQuery.get(c.phrase) || null;
    return { keyword: c.phrase, intent: intentOf(c.phrase),
      // Relative priority inside this site: evidence strength, boosted by
      // the owner's real impressions when supplied. NOT search volume.
      priority: Math.min(100, Math.round(100 * c.evidenceScore / topScore) +
        (real?.impressions ? Math.min(15, Math.round(Math.log10(real.impressions + 1) * 5)) : 0)),
      evidence: Object.entries(c.sources).map(([s, n]) => `${s}×${n}`).join(', '),
      occurrences: c.occurrences, sourcePages: c.pages.slice(0, 5),
      pageCount: c.pages.length,
      searchData: real ? { source: searchSource || 'search-export',
        impressions: real.impressions, clicks: real.clicks,
        position: real.position } : null,
      demand: real ? 'measured (your export)' : 'not measured — no volume data' };
  }).sort((a, b) => b.priority - a.priority || a.keyword.localeCompare(b.keyword));
  // Real queries the site ranks for but no page targets by name.
  const targeted = new Set(ranked.map(c => c.phrase));
  const untargetedQueries = [...searchByQuery.values()]
    .filter(q => !targeted.has(q.query) && q.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions).slice(0, 15)
    .map(q => ({ ...q, intent: intentOf(q.query),
      strikingDistance: q.position != null && q.position >= 4 && q.position <= 20 }));

  // ---- per-page: primary keyword, problems, next content action
  const inlinks = new Map(pages.map(pg => [nodeId(pg.url, pg.url), 0]));
  for (const pg of pages) for (const a of pg.anchors || []) {
    const id = nodeId(a.href, pg.url);
    if (id && inlinks.has(id) && id !== nodeId(pg.url, pg.url))
      inlinks.set(id, inlinks.get(id) + 1);
  }
  const primaryOf = pg => {
    const mine = pagePhrases.get(pg.url) || new Map();
    const best = [...mine.entries()]
      .map(([phrase, score]) => ({ phrase,
        score: score * (1 + Math.log2((cand.get(phrase)?.pages.size) || 1)) }))
      .sort((a, b) => b.score - a.score || b.phrase.length - a.phrase.length || a.phrase.localeCompare(b.phrase))[0];
    return best?.phrase || null;
  };
  const pageRows = pages.map(pg => {
    const primary = primaryOf(pg);
    const problems = [];
    if (!pg.title) problems.push('missing title');
    else if (pg.title.length < 10 || pg.title.length > 60)
      problems.push(`title ${pg.title.length} chars (aim 10-60)`);
    if (!pg.description) problems.push('missing meta description');
    if (!(pg.h1 || []).length) problems.push('missing H1');
    if (primary && pg.title && !pg.title.toLowerCase().includes(primary.split(' ')[0]))
      problems.push(`title does not mention its main topic ("${primary}")`);
    if (pg.wordCount < 300) problems.push(`thin content (${pg.wordCount} words)`);
    const questionHeadings = (pg.headings || [])
      .filter(h => /\?$/.test(h.text) || /^(what|how|why|when|where|which|who)\b/i.test(h.text)).length;
    if (pg.wordCount >= 300 && !questionHeadings)
      problems.push('no question-style heading (weak for AI answers / People Also Ask)');
    const linksIn = inlinks.get(nodeId(pg.url, pg.url)) || 0;
    if (pages.length > 1 && linksIn === 0 && nodeId(pg.url, pg.url) !== '/')
      problems.push('no internal links pointing here (orphan)');
    const supporting = [...(pagePhrases.get(pg.url) || new Map()).entries()]
      .filter(([ph]) => ph !== primary)
      .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([ph]) => ph);
    const nextAction = !primary
      ? 'MANUAL: decide this page\'s one topic, then put it in the title + H1.'
      : pg.wordCount < 300
        ? `Expand this page around "${primary}": direct answer first, then sections for ${supporting.slice(0, 3).join(', ') || 'its sub-questions'}.`
        : !questionHeadings
          ? `Add question-style H2s under "${primary}" (what/how/why) with short direct answers.`
          : `Strengthen "${primary}": refresh facts, add internal links from related pages, cover ${supporting[0] || 'one sub-topic'} deeper.`;
    return { url: pg.url, title: pg.title || '', words: pg.wordCount,
      primaryKeyword: primary, intent: primary ? intentOf(primary) : null,
      supportingKeywords: supporting, problems, nextContentAction: nextAction,
      inlinks: linksIn, questionHeadings };
  });
  // Cannibalization: same primary keyword owned by 2+ pages.
  const byPrimary = new Map();
  for (const r of pageRows) if (r.primaryKeyword) {
    if (!byPrimary.has(r.primaryKeyword)) byPrimary.set(r.primaryKeyword, []);
    byPrimary.get(r.primaryKeyword).push(r.url);
  }
  const cannibalization = [...byPrimary.entries()]
    .filter(([, urls]) => urls.length > 1)
    .map(([keyword, urls]) => ({ keyword, urls }));
  // Every per-page problem is also a full issue with guide, not only a
  // table cell — score/table-only findings are not acceptable output.
  for (const r of pageRows) for (const problem of r.problems) {
    const id = problem.startsWith('missing title') ? 'keyword-missing-title'
      : problem.startsWith('title ') ? 'keyword-title-length'
      : problem.startsWith('missing meta') ? 'keyword-missing-description'
      : problem.startsWith('missing H1') ? 'keyword-missing-h1'
      : problem.startsWith('title does not') ? 'keyword-title-topic'
      : problem.startsWith('thin content') ? 'keyword-thin-content'
      : problem.startsWith('no question') ? 'keyword-question-headings'
      : 'keyword-orphan-page';
    const topic = r.primaryKeyword || '[main topic]';
    const solution = id === 'keyword-missing-title' || id === 'keyword-title-length' || id === 'keyword-title-topic'
      ? `<title>${topic} — [real benefit or category] | [Site Name]</title>`
      : id === 'keyword-missing-description'
        ? `<meta name="description" content="[50-160 characters: what ${topic} offers and why to click]">`
        : id === 'keyword-missing-h1' ? `<h1>${topic}</h1>`
        : id === 'keyword-question-headings'
          ? `<h2>What is ${topic}?</h2>\n<p>[40-60 word direct answer with true facts.]</p>\n<h2>How does ${topic} work?</h2>`
          : id === 'keyword-orphan-page'
            ? `<p>See also <a href="${r.url}">${topic}</a>.</p>`
            : `<!-- Expand ${r.url} around "${topic}": direct answer, H2 sub-questions, real proof/examples, FAQ. MANUAL: true content only. -->`;
    issues.push(makeIssue(id, id.includes('missing') || id === 'keyword-orphan-page' ? 'high' : 'medium', r.url,
      `${problem} on ${r.url}`, `${r.url} — ${problem}; primary keyword: ${r.primaryKeyword || 'none detected'}; words: ${r.words}`,
      'This weakens topical clarity, click appeal, internal authority, or AI-answer extractability for the page.',
      solution,
      ['Open the page/template/CMS field that controls this element.',
       'Apply the code/content example, replacing [brackets] with true page-specific words.',
       'Keep one primary topic per page; do not keyword-stuff.'],
      'Re-run: node scripts/intel.mjs keywords <dir> — this problem no longer appears for the page.'));
  }
  for (const c of cannibalization)
    issues.push(makeIssue('keyword-cannibalization', 'medium', c.urls[0],
      `Pages compete for "${c.keyword}": ${c.urls.join(' vs ')}`,
      `${c.urls.length} pages share the same primary keyword "${c.keyword}" (from their titles/H1s/headings)`,
      'Two pages targeting one query split clicks and links; engines must guess which to show.',
      'Keep one page as the owner of this keyword; retitle/re-head the others to their own distinct sub-topic, or merge + 301.',
      ['Pick the stronger page (more words, more internal links) as owner.',
       'Give each other page a distinct primary keyword from the suggestions table.',
       'Cross-link them with descriptive, different anchors.'],
      'Re-run: node scripts/intel.mjs keywords <dir> — the pair no longer shares a primary keyword.'));
  for (const r of pageRows.filter(x => x.words < 100))
    issues.push(makeIssue('thin-topic-page', 'medium', r.url,
      `Thin page with a clear topic: ${r.url} (${r.words} words${r.primaryKeyword ? `, topic "${r.primaryKeyword}"` : ''})`,
      `${r.url} — ${r.words} words; problems: ${r.problems.join('; ') || 'none'}`,
      'A page that names a topic but barely covers it rarely satisfies the searcher or earns an AI citation.',
      `MANUAL: expand around "${r.primaryKeyword || 'its topic'}" with real answers — what it is, who it is for, how it works, proof, FAQ. Mendserp will not invent the content.`,
      ['Write the 40-60 word direct answer first.',
       'Add one H2 per sub-question (supporting keywords in the table).',
       'Add 2-3 internal links from related pages.'],
      'Re-run keywords + content analysis: words >= 300 and the problem list shrinks.'));
  for (const q of untargetedQueries.filter(x => x.strikingDistance).slice(0, 5))
    issues.push(makeIssue('untargeted-query', 'high', q.page || q.query,
      `Real query with no page targeting it: "${q.query}" (position ${q.position}, ${q.impressions} impressions in your export)`,
      `"${q.query}" — impressions ${q.impressions}, clicks ${q.clicks}, position ${q.position} (${searchSource || 'your search export'}); no title/H1/heading on the site uses this phrase`,
      'Searchers already find you for this phrase, but no page is built to answer it — the easiest content win there is.',
      `Improve ${q.page || 'the ranking page'} for "${q.query}" (direct answer, sub-questions, internal links), or write one focused page for it.`,
      ['Open the ranking page; check the first screen answers the query.',
       'Add the phrase naturally to title/H1/H2 where truthful.',
       'Wait 2-4 weeks and re-export to compare.'],
      'Re-run with the new export: position/impressions improve for this query.'));

  // ---- content plan: what to write/expand next, evidence first
  const ideas = [];
  const push = idea => { if (!ideas.some(i => i.title === idea.title)) ideas.push(idea); };
  for (const r of pageRows.filter(x => x.words < 300 && x.primaryKeyword)
      .sort((a, b) => a.words - b.words).slice(0, 8))
    push({ type: 'expand-existing', title: `Expand: ${r.title || r.url}`,
      targetKeyword: r.primaryKeyword, page: r.url,
      why: `Page exists but is thin (${r.words} words); topic already named in its title/headings.`,
      outline: ['Direct answer (40-60 words)', ...r.supportingKeywords.slice(0, 3)
        .map(s => `Section: ${s}`), 'FAQ (real questions)'],
      priority: Math.min(100, 55 + Math.round((300 - r.words) / 10)) });
  for (const s of suggestions.slice(0, 10)) {
    if (s.pageCount === 1 && s.priority >= 40)
      push({ type: 'supporting-content',
        title: `${cap(s.keyword)} — questions answered`,
        targetKeyword: s.keyword, page: s.sourcePages[0] || null,
        why: `Strong on-site evidence (${s.evidence}) but only 1 page covers it; a supporting piece builds the topic cluster.`,
        outline: [`What is ${s.keyword}?`, `How does ${s.keyword} work?`,
          `Common mistakes with ${s.keyword}`, 'FAQ (real questions)'],
        priority: Math.round(s.priority * 0.8) });
    if (s.intent === 'commercial' || s.intent === 'transactional')
      push({ type: 'buying-guide',
        title: `${cap(s.keyword)} — honest comparison / buying guide`,
        targetKeyword: s.keyword, page: s.sourcePages[0] || null,
        why: `Commercial phrase already used on the site (${s.evidence}); buyers need criteria, not claims. MANUAL: only real prices/facts you can stand behind.`,
        outline: ['Who it is for', 'What to compare (criteria)', 'Real options + trade-offs', 'FAQ'],
        priority: Math.round(s.priority * 0.85) });
  }
  for (const q of untargetedQueries.slice(0, 8))
    push({ type: 'search-demand', title: `Answer the real query: "${q.query}"`,
      targetKeyword: q.query, page: q.page,
      why: `Your export: ${q.impressions} impressions, position ${q.position ?? '—'} — measured demand, no page targets it yet.`,
      outline: ['Direct answer first', 'Sub-questions', 'Internal links from related pages'],
      priority: Math.min(100, 60 + Math.round(Math.log10(q.impressions + 1) * 12) +
        (q.strikingDistance ? 10 : 0)) });
  // Local idea only when a real place is named on the site.
  const place = detectPlace(pages);
  if (place && suggestions.length)
    push({ type: 'local', title: `${cap(suggestions[0].keyword)} in ${place}`,
      targetKeyword: `${suggestions[0].keyword} in ${place}`, page: null,
      why: `"${place}" is named on the site (address/schema/text); a local page can serve nearby searchers. MANUAL: real address, hours, service area only.`,
      outline: ['Service + area', 'Real address/hours/contact', 'Local proof (real reviews only)', 'FAQ'],
      priority: 50 });
  ideas.sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title));
  for (let i = ideas.length - 1; i > 0; i--)
    if (ideas[i].type === 'supporting-content' && ideas.slice(0, i).some(k =>
      k.type === 'supporting-content' &&
      (k.targetKeyword.includes(ideas[i].targetKeyword) ||
       ideas[i].targetKeyword.includes(k.targetKeyword))))
      ideas.splice(i, 1);

  const summary = { pages: pages.length, keywordSuggestions: suggestions.length,
    contentIdeas: ideas.length, cannibalization: cannibalization.length,
    thinPages: pageRows.filter(r => r.words < 300).length,
    pagesWithProblems: pageRows.filter(r => r.problems.length).length,
    searchData: searchByQuery.size
      ? `${searchByQuery.size} real queries from ${searchSource || 'your export'}`
      : 'none supplied — demand not measured (no invented volume)',
    demandNote: 'Priority = relative evidence inside this site, NOT search volume. ' +
      'Validate demand in Search Console / Bing / Keyword Planner.' };
  const health = Math.max(0, Math.min(100, 100 -
    pageRows.filter(r => r.problems.length).length * 4 - cannibalization.length * 6));
  return { kind: 'keywords',
    title: 'Content + keyword suggestions (from your own pages)',
    health, summary, topics, suggestions, untargetedQueries,
    pages: pageRows, cannibalization, contentIdeas: ideas.slice(0, 20),
    disclaimer: 'No search-volume/difficulty data exists in Mendserp and none is invented here. ' +
      'Priority = relative evidence strength inside this site' +
      (searchByQuery.size ? ' plus your real impressions.' : '.') +
      ' Validate demand in Search Console / Bing / Keyword Planner before investing heavily.',
    issues: issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] ||
      String(a.page).localeCompare(String(b.page))),
    tables: [
      { title: 'Keyword suggestions (evidence from your titles/headings/anchors/URLs — demand not measured)',
        headers: ['Keyword', 'Intent', 'Priority', 'Evidence', 'Pages', 'Real impressions (your export)'],
        rows: suggestions.map(s => [s.keyword, s.intent, s.priority, s.evidence,
          s.pageCount, s.searchData ? `${s.searchData.impressions} (pos ${s.searchData.position ?? '—'})` : 'not measured']) },
      { title: 'Content plan — what to write or expand next',
        headers: ['Priority', 'Idea (working title)', 'Target keyword', 'Why (evidence)'],
        rows: ideas.slice(0, 20).map(i => [i.priority, i.title, i.targetKeyword, i.why]) },
      { title: 'Per page: primary keyword, problems, next content action',
        headers: ['Page', 'Primary keyword', 'Intent', 'Words', 'Problems', 'Next content action'],
        rows: pageRows.map(r => [r.url, r.primaryKeyword || '—', r.intent || '—',
          r.words, r.problems.join('; ') || 'none', r.nextContentAction]) },
      ...(untargetedQueries.length ? [{ title: 'Real queries no page targets (your export)',
        headers: ['Query', 'Intent', 'Impressions', 'Clicks', 'Position', 'Striking distance'],
        rows: untargetedQueries.map(q => [q.query, q.intent, q.impressions, q.clicks,
          q.position ?? '—', q.strikingDistance ? 'YES' : '']) }] : []),
      { title: 'Site topics (most-mentioned terms)',
        headers: ['Topic term', 'Mentions', 'Pages'],
        rows: topics.slice(0, 15).map(t => [t.term, t.mentions, t.pages]) },
    ] };
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
function detectPlace(pages) {
  for (const pg of pages) {
    for (const s of pg.jsonLd || []) {
      const addr = JSON.stringify(s).match(/"addressLocality"\s*:\s*"([^"]+)"/);
      if (addr) return addr[1];
    }
  }
  const counts = new Map();
  for (const pg of pages)
    for (const e of entitiesOf(pg.text))
      if (/^[A-Z][a-z]+( [A-Z][a-z]+)?$/.test(e.name) &&
          new RegExp(`\\bin ${e.name}\\b`).test(pg.text))
        counts.set(e.name, (counts.get(e.name) || 0) + e.count);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 3 ? best[0] : null;
}
