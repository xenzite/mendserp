// Mendserp Suite (v1.5) — the 100-function master surface.
// Honesty contract: local analysis + user-supplied imports + BYOK only.
// No invented search volume, backlink index, rank, traffic, revenue,
// review, citation or competitor data. Import analyzers label their source.
import { enrichIssueGuide } from './guide.mjs';
import { parseCsv, tokens, entitiesOf, nodeId } from './intel.mjs';
import { escapeHtml } from './seo.mjs';

export const SUITE_VERSION = '2.1.0';
const F = (id, name, category, status, how) => ({ id, name, category, status, how });
export const FUNCTION_REGISTRY = [
  F(1,'SEO audit score + checks','Technical','existing','audit'),
  F(2,'Safe auto-fix dry-run diff','Fix','existing','fix'),
  F(3,'Verify + proof trace','Fix','existing','audit/fix'),
  F(4,'BFS live crawler','Technical','existing','audit --crawl'),
  F(5,'Robots validation','Technical','existing','crawl'),
  F(6,'Sitemap validation','Technical','existing','crawl'),
  F(7,'Schema validation','Technical','existing','crawl/intel'),
  F(8,'Internal-link graph + map','Links','existing','intel graph'),
  F(9,'Anchor-quality analysis','Links','existing','intel graph'),
  F(10,'Orphan + depth analysis','Links','existing','intel graph'),
  F(11,'Duplicate + cannibalization','Content','existing','intel content'),
  F(12,'Readability, E-E-A-T, direct answer','Content','existing','intel content'),
  F(13,'Image depth','Media','existing','intel images'),
  F(14,'Competitor crawl compare','Competitor','existing','intel compare'),
  F(15,'GSC/Bing CSV priorities','Analytics','existing','intel search'),
  F(16,'Keyword + content suggestions','Keywords','existing','intel keywords'),
  F(17,'Framework fix plans','Fix','existing','intel fix-plan'),
  F(18,'Migration + redirect mapping','Technical','existing','intel migration'),
  F(19,'404/410 monitor','Technical','existing','intel not-found'),
  F(20,'Accessibility depth','Technical','existing','intel a11y'),
  F(21,'Security headers/config','Technical','existing','intel security'),
  F(22,'Local + ecommerce depth','Vertical','existing','intel local/ecommerce'),
  F(23,'llms.txt generate + validate','AEO/GEO','existing','intel llms'),
  F(24,'Server-log analyser','Analytics','existing','intel logs'),
  F(25,'AI bot analytics','AEO/GEO','existing','intel ai-bots'),
  F(26,'AI citability score','AEO/GEO','existing','intel citability'),
  F(27,'CWV lab + optional PSI','Performance','existing','intel cwv'),
  F(28,'Custom extraction','Technical','existing','intel extract'),
  F(29,'Monitoring alerts + plan','Workflow','existing','intel monitor'),
  F(30,'Drift, CI gate, SARIF, PR comment','Workflow','existing','audit/drift/action'),
  F(31,'MCP server','Workflow','existing','mcp'),
  F(32,'GitHub Action','Workflow','existing','action.yml'),
  F(33,'Config, custom checks, plugins','Workflow','existing','config/plugins'),
  F(34,'Client/white-label report','Reporting','existing','intel client-report'),
  F(35,'i18n report summaries','Reporting','existing','--lang'),
  F(36,'IndexNow submission','Indexing','existing','indexnow'),
  F(37,'Rendered-vs-served diff','Technical','existing','audit --render'),
  F(38,'AI prompt spot-check (BYOK)','AEO/GEO','existing-byok','intel prompts'),
  F(39,'Paid-data provider interfaces (BYOK)','Data','existing-byok','intel byok'),
  F(40,'Python edition','Workflow','existing','python/mendserp.py'),
  F(41,'31 skills + 25 specialist agents','Workflow','existing','skills/agents'),
  F(42,'Proof suite + benchmark','Trust','existing','benchmark'),
  F(43,'Striking distance + decay','Analytics','existing','intel search'),
  F(44,'Internal-link suggestions','Links','existing','intel fix-plan'),
  F(45,'Schema generation','Technical','existing','intel fix-plan'),
  F(46,'Redirect files (5 formats)','Technical','existing','intel migration'),
  F(47,'Canonical + hreflang checks','Technical','existing','audit'),
  F(48,'Duplicate title/description','Content','existing','audit'),
  F(49,'Broken internal links','Technical','existing','audit'),
  F(50,'JS-shell detection','Technical','existing','audit'),
  F(51,'Per-engine readiness','Reporting','existing','audit'),
  F(52,'Problem→Why→Exact Solution→A-to-Z beginner steps→Code example→Verify','Fix','existing','all reports'),
  F(53,'MD/HTML/CSV/JSON reports','Reporting','existing','all commands'),
  F(54,'SSRF guard + polite crawl','Trust','existing','crawl'),
  F(55,'Suppressions + weight overrides','Workflow','existing','config'),
  F(56,'Template-level issue grouping','Technical','new','intel templates'),
  F(57,'Audit history + trend','Reporting','new','intel history'),
  F(58,'Local dashboard (static HTML)','Reporting','new','intel dashboard'),
  F(59,'Backlink import analyser','Links','new-import','intel backlinks'),
  F(60,'Backlink new/lost compare','Links','new-import','intel backlinks --previous'),
  F(61,'Link gap from competitor imports','Links','new-import','intel backlinks --competitor'),
  F(62,'Anchor distribution + risk signals','Links','new-import','intel backlinks'),
  F(63,'Rank import tracker','Rank','new-import','intel ranks'),
  F(64,'Rank visibility + movement','Rank','new-import','intel ranks'),
  F(65,'SERP-feature import analysis','Rank','new-import','intel ranks'),
  F(66,'Local rank-grid import','Local','new-import','intel ranks'),
  F(67,'Keyword clustering','Keywords','new','intel clusters'),
  F(68,'SERP-overlap clustering (import)','Keywords','new-import','intel clusters --serp'),
  F(69,'Content brief generator','Content','new','intel brief'),
  F(70,'Topical map + cluster gaps','Content','new','intel topical-map'),
  F(71,'Content refresh queue','Content','new','intel suite'),
  F(72,'Competitor content gap','Competitor','new','intel content-gap'),
  F(73,'Entity + brand consistency','AEO/GEO','new','intel suite'),
  F(74,'Citation import share-of-voice','AEO/GEO','new-import','intel citations'),
  F(75,'AI mention sentiment (import)','AEO/GEO','new-import','intel citations'),
  F(76,'Prompt library generator','AEO/GEO','new','intel prompt-library'),
  F(77,'Answer extractability depth','AEO/GEO','new','intel suite'),
  F(78,'Brand fact sheet + llms-full','AEO/GEO','new','intel generate'),
  F(79,'GA4/analytics CSV import','Analytics','new-import','intel analytics'),
  F(80,'Content ROI from supplied revenue','Analytics','new-import','intel analytics'),
  F(81,'Review import analyser','Local','new-import','intel reviews'),
  F(82,'NAP consistency checker','Local','new','intel suite'),
  F(83,'Product feed validator','Ecommerce','new-import','intel feed'),
  F(84,'Merchant listing consistency','Ecommerce','new','intel suite'),
  F(85,'Video sitemap generator','Media','new','intel generate'),
  F(86,'Image sitemap generator','Media','new','intel generate'),
  F(87,'News sitemap generator','Media','new','intel generate'),
  F(88,'Breadcrumb schema generator','Technical','new','intel generate'),
  F(89,'FAQ schema from existing Q/A','Technical','new','intel generate'),
  F(90,'Robots.txt generator + tester','Technical','new','intel generate/robots-test'),
  F(91,'Sitemap generator + index splitter','Technical','new','intel generate'),
  F(92,'Hreflang generator + matrix','Technical','new','intel generate'),
  F(93,'SERP snippet preview + pixel width','Content','new','intel suite'),
  F(94,'Social preview audit','Content','new','intel suite'),
  F(95,'Manifest + favicon audit','Technical','new','intel suite'),
  F(96,'Resource/font/asset audit','Performance','new','intel suite'),
  F(97,'Mixed-content audit','Technical','new','intel suite'),
  F(98,'URL parameter/faceted audit','Technical','new','intel suite'),
  F(99,'Pagination audit','Technical','new','intel suite'),
  F(100,'Roadmap + task-board generator','Workflow','new','intel roadmap'),
];
export function analyzeFunctionRegistry() {
  const by = k => FUNCTION_REGISTRY.filter(f => f.status.startsWith(k)).length;
  return result('functions', '100-function master registry', 100,
    { functions: 100, existing: by('existing'), newInSuite: by('new'),
      importBased: FUNCTION_REGISTRY.filter(f => f.status.includes('import')).length,
      byok: FUNCTION_REGISTRY.filter(f => f.status.includes('byok')).length },
    [{ title: 'All 100 functions (existing v1.4 count toward the 100; no duplicates)',
      headers: ['#','Function','Category','Status','How'],
      rows: FUNCTION_REGISTRY.map(f => [f.id, f.name, f.category, f.status, f.how]) }],
    [], { functions: FUNCTION_REGISTRY,
      honesty: 'Paid databases are never invented: backlink/rank/citation/traffic data comes from user imports or BYOK providers.' });
}

// ------------------------------------------------------------- helpers
const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
const sortIssues = a => a.sort((x,y)=>sevRank[x.severity]-sevRank[y.severity]||String(x.page).localeCompare(String(y.page))||x.id.localeCompare(y.id));
function issue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem, exactChange: solution, why, verify } });
}
function result(kind, title, health, summary, tables, issues, extra = {}) {
  return { kind, title, health: Math.max(0, Math.min(100, Math.round(health))),
    summary, tables, issues: sortIssues(issues || []), ...extra };
}
const healthOf = (units, issues) => !units ? 100 : Math.max(0, Math.round(
  100 * (1 - new Set(issues.map(i=>i.unit||i.page)).size / units) -
  Math.min(20, issues.filter(i=>['critical','high'].includes(i.severity)).length * 2)));
export function rowsFromCsv(text) {
  const raw = parseCsv(text); if (raw.length < 2) return [];
  const head = raw[0].map(h => h.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''));
  return raw.slice(1).map(r => Object.fromEntries(head.map((h,i)=>[h,(r[i]||'').trim()])));
}
const pick = (r, ...names) => { for (const n of names) if (r[n]) return r[n]; return ''; };
const num = v => { const n = parseFloat(String(v??'').replace(/[,%\s$£€]/g,'')); return Number.isFinite(n)?n:null; };
const hostOf = u => { try { return new URL(/^https?:/i.test(u)?u:'https://'+u).hostname.replace(/^www\./,''); } catch { return ''; } };
const pathOf = u => { try { return new URL(u,'https://mendserp.local').pathname; } catch { return String(u||'/'); } };
const escXml = s => escapeHtml(s).replace(/'/g,'&apos;');
const countBy = (arr, fn) => { const m=new Map(); for(const x of arr){const k=fn(x); if(k)m.set(k,(m.get(k)||0)+1);} return [...m].sort((a,b)=>b[1]-a[1]); };
const pct = (a,b)=>b?Math.round(a/b*1000)/10:0;

// ------------------------------------------------- 56 template grouping
export function templateOf(url) {
  return pathOf(url).split('/').map(seg =>
    /^\d+$/.test(seg) ? ':id' : /^[0-9a-f-]{16,}$/i.test(seg) ? ':hash' :
    seg.length > 28 ? ':slug' : seg).join('/') || '/';
}
export function analyzeTemplates(pages, auditPages = null) {
  const groups = new Map();
  for (const pg of pages) {
    const t = templateOf(pg.url);
    if (!groups.has(t)) groups.set(t,{template:t,pages:[],issues:new Map()});
    groups.get(t).pages.push(pg.url);
  }
  if (auditPages) for (const ap of auditPages) {
    const g = groups.get(templateOf(ap.url || ap.path)); if (!g) continue;
    for (const c of ap.checks || []) if (c.status === 'fail')
      g.issues.set(c.id,(g.issues.get(c.id)||0)+1);
  }
  const rows=[...groups.values()].sort((a,b)=>b.pages.length-a.pages.length).map(g=>({
    template:g.template,pages:g.pages.length,examples:g.pages.slice(0,3),
    topIssues:[...g.issues].sort((a,b)=>b[1]-a[1]).slice(0,5)
      .map(([id,n])=>({id,pages:n,pct:pct(n,g.pages.length)}))}));
  const issues=[];
  for(const r of rows) for(const t of r.topIssues) if(r.pages>=3&&t.pct>=60)
    issues.push(issue('template-issue','high',r.template,
      `Template fix: ${t.id} fails on ${t.pages}/${r.pages} pages (${t.pct}%)`,
      `${r.template} — ${t.id} on ${t.pages} of ${r.pages} pages; examples ${r.examples.join(', ')}`,
      'One template/component fix repairs every affected page at once.',
      `Fix ${t.id} in the shared template/component for ${r.template}, not page by page.`,
      ['Find the shared layout/component.','Apply the fix once.','Re-audit 3 sample pages, then the whole template.'],
      'Re-run intel templates: the template issue disappears.'));
  return result('templates','Template-level grouping (#56)',healthOf(Math.max(rows.length,1),issues),
    {templates:rows.length,pages:pages.length,templateFixes:issues.length},
    [{title:'Templates (one fix, many pages)',headers:['Template','Pages','Top failing checks','Examples'],
      rows:rows.map(r=>[r.template,r.pages,r.topIssues.map(t=>`${t.id} ${t.pages} (${t.pct}%)`).join('; ')||'—',r.examples.join(', ')])}],
    issues,{templates:rows});
}

// ------------------------------------------- 57/58 history + dashboard
export function analyzeHistory(audits) {
  const rows=(audits||[]).map((a,i)=>({index:i+1,date:a.date||a.generatedAt||a.timestamp||`run ${i+1}`,
    target:a.target||'',score:a.score??a.health??null,pages:a.pageCount??a.pages?.length??null,
    critical:a.critical?.length??0})).filter(r=>r.score!=null);
  const delta=rows.length>1?rows.at(-1).score-rows[0].score:null;
  const issues=[];
  if(rows.length>1&&delta<=-5)issues.push(issue('score-trend-down','high',rows.at(-1).target||'history',
    `Score trend down ${Math.abs(delta)} points (${rows[0].score} → ${rows.at(-1).score})`,
    rows.map(r=>`${r.date}: ${r.score}`).join('; '),'A falling trend means regressions are accumulating faster than fixes.',
    'Open the drift compare between first and latest audit and fix regressed checks first.',
    ['Run drift baseline vs current.','Fix critical/high regressions.','Re-audit and append to history.'],
    'Next history run shows the trend flat or rising.'));
  return result('history','Audit history + trend (#57)',rows.at(-1)?.score??100,
    {runs:rows.length,latestScore:rows.at(-1)?.score??'—',trendDelta:delta??'—'},
    [{title:'History',headers:['Run','Date','Target','Score','Pages','Critical'],
      rows:rows.map(r=>[r.index,r.date,r.target,r.score,r.pages??'—',r.critical])}],
    issues,{history:rows});
}
export function renderDashboard(history, extra={}) {
  const rows=history.history||[];
  const max=100, pts=rows.map((r,i)=>`${rows.length<2?50:i/(rows.length-1)*560+20},${180-r.score/max*150}`).join(' ');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mendserp Dashboard</title><style>body{font-family:system-ui;background:#100024;color:#f5f4fc;margin:24px}.card{background:#1e023f;border:1px solid #6d5bd055;border-radius:14px;padding:18px;margin:14px 0}table{width:100%;border-collapse:collapse}td,th{padding:7px;border-bottom:1px solid #ffffff22;text-align:left}.big{font-size:44px;font-weight:800}</style></head><body><h1>Mendserp Dashboard</h1><div class="card"><div class="big">${rows.at(-1)?.score??'—'}/100</div><p>Latest score · ${rows.length} run(s) · trend ${history.summary?.trendDelta??'—'} · local file, no data uploaded</p><svg viewBox="0 0 600 200" width="100%"><polyline fill="none" stroke="#b79cff" stroke-width="4" points="${pts}"/></svg></div><div class="card"><table><tr><th>Date</th><th>Target</th><th>Score</th><th>Pages</th></tr>${rows.map(r=>`<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(r.target)}</td><td>${r.score}</td><td>${r.pages??'—'}</td></tr>`).join('')}</table></div>${extra.note?`<p>${escapeHtml(extra.note)}</p>`:''}</body></html>\n`;
}

// -------------------------------------- 59-62 backlinks (user import)
export function parseBacklinks(text) {
  return rowsFromCsv(text).map(r=>({
    source:pick(r,'source_url','referring_page_url','referring_page','page_url','url_from','source','backlink_url','url'),
    target:pick(r,'target_url','target_page','url_to','destination_url','landing_page','target'),
    anchor:pick(r,'anchor_text','anchor','link_anchor'),
    rel:pick(r,'rel','link_type','type','nofollow'),
    firstSeen:pick(r,'first_seen','first_found','date_first_seen'),
    lastSeen:pick(r,'last_seen','last_found','date_last_seen'),
    domainRating:num(pick(r,'domain_rating','dr','domain_authority','da','authority_score','as')),
  })).filter(r=>r.source);
}
const linkKey=r=>`${r.source}|${r.target}|${r.anchor}`.toLowerCase();
export function analyzeBacklinks(rows,{previous=null,competitor=null,brand=''}={}) {
  const domains=countBy(rows,r=>hostOf(r.source));
  const anchors=countBy(rows,r=>(r.anchor||'(empty)').toLowerCase());
  const targets=countBy(rows,r=>pathOf(r.target||'/'));
  const nofollow=rows.filter(r=>/nofollow|sponsored|ugc/i.test(r.rel)).length;
  const exact=brand?rows.filter(r=>r.anchor.toLowerCase()===brand.toLowerCase()).length:0;
  const issues=[];
  if(rows.length&&domains.length===1)issues.push(issue('backlink-concentration','medium','backlinks',
    'All imported backlinks come from one referring domain',`${rows.length} links, 1 domain (${domains[0][0]})`,
    'Concentration is fragile: losing that one source loses the whole profile in this import.',
    'Earn links from additional relevant sites; do not buy links.',
    ['List relevant publications/communities.','Create a linkable asset (data, tool, guide).','Outreach with a specific reason.'],
    'Re-import: referring domains increase.'));
  if(brand&&rows.length&&pct(exact,rows.length)>40)issues.push(issue('anchor-over-optimization','medium','backlinks',
    `Exact-match brand anchor on ${pct(exact,rows.length)}% of imported links`,
    `${exact}/${rows.length} anchors exactly "${brand}"`,
    'Unnatural anchor patterns can look manipulative; this is a signal to review, not a penalty verdict.',
    'Let future anchors be natural (brand, URL, descriptive); never buy exact-match anchors.',
    ['Review sources.','Disavow only clearly spammy links you cannot remove.','Focus on earned, relevant links.'],
    'Re-import: anchor distribution diversifies.'));
  let change=null,gap=[];
  if(previous){const cur=new Set(rows.map(linkKey)),prev=new Set(previous.map(linkKey));
    change={newLinks:rows.filter(r=>!prev.has(linkKey(r))),lostLinks:previous.filter(r=>!cur.has(linkKey(r)))};}
  if(competitor){const mine=new Set(domains.map(d=>d[0]));
    gap=countBy(competitor,r=>hostOf(r.source)).filter(([d])=>d&&!mine.has(d))
      .map(([domain,links])=>({domain,competitorLinks:links,
        example:competitor.find(r=>hostOf(r.source)===domain)?.source}));}
  return result('backlinks','Backlink import analyser (#59-62)',healthOf(Math.max(rows.length,1),issues),
    {source:'user import (not a Mendserp index)',links:rows.length,referringDomains:domains.length,
     nofollowPct:pct(nofollow,rows.length),topTarget:targets[0]?.[0]||'—',
     ...(change?{newLinks:change.newLinks.length,lostLinks:change.lostLinks.length}:{}),
     ...(competitor?{linkGapDomains:gap.length}:{})},
    [{title:'Referring domains',headers:['Domain','Links','Share %'],rows:domains.slice(0,30).map(([d,n])=>[d,n,pct(n,rows.length)])},
     {title:'Anchor distribution',headers:['Anchor','Links','Share %'],rows:anchors.slice(0,30).map(([a,n])=>[a,n,pct(n,rows.length)])},
     {title:'Most-linked target pages',headers:['Target','Links'],rows:targets.slice(0,20)},
     ...(gap.length?[{title:'Link gap — domains linking to competitor import, not yours',headers:['Domain','Competitor links','Example source'],rows:gap.slice(0,30).map(g=>[g.domain,g.competitorLinks,g.example])}]:[]),
     ...(change?[{title:'New / lost vs previous import',headers:['Change','Source','Target','Anchor'],
       rows:[...change.newLinks.map(r=>['NEW',r.source,r.target,r.anchor]),...change.lostLinks.map(r=>['LOST',r.source,r.target,r.anchor])].slice(0,50)}]:[])],
    issues,{domains:domains.map(([domain,links])=>({domain,links})),anchors:anchors.map(([anchor,links])=>({anchor,links})),change,gap});
}

// ------------------------------------------- 63-66 ranks (user import)
export function parseRanks(text){return rowsFromCsv(text).map(r=>({
  keyword:pick(r,'keyword','query','search_term'),url:pick(r,'url','ranking_url','page','landing_page'),
  position:num(pick(r,'position','rank','current_position')),previous:num(pick(r,'previous_position','prev_position','position_change_from')),
  date:pick(r,'date','checked_at'),location:pick(r,'location','city','geo'),device:pick(r,'device'),
  feature:pick(r,'serp_feature','feature','features'),volume:num(pick(r,'search_volume','volume')),
  lat:num(pick(r,'lat','latitude')),lng:num(pick(r,'lng','lon','longitude')),
})).filter(r=>r.keyword&&r.position!=null);}
export function analyzeRanks(rows){
  const buckets={'1':0,'2-3':0,'4-10':0,'11-20':0,'21-50':0,'51+':0};
  for(const r of rows)buckets[r.position<=1?'1':r.position<=3?'2-3':r.position<=10?'4-10':r.position<=20?'11-20':r.position<=50?'21-50':'51+']++;
  // Visibility index: transparent CTR-curve weighting of supplied positions;
  // volume only if the import supplied it (labelled), else equal weight.
  const ctr=p=>p<=1?.28:p<=2?.15:p<=3?.11:p<=5?.07:p<=10?.035:p<=20?.012:.005;
  const vis=rows.reduce((s,r)=>s+ctr(r.position)*(r.volume??1),0);
  const visMax=rows.reduce((s,r)=>s+.28*(r.volume??1),0);
  const movers=rows.filter(r=>r.previous!=null).map(r=>({...r,delta:r.previous-r.position}))
    .sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  const features=countBy(rows.flatMap(r=>r.feature?r.feature.split(/[;|]/).map(x=>x.trim()):[]),x=>x);
  const grid=rows.filter(r=>r.lat!=null&&r.lng!=null);
  const issues=[];
  for(const r of movers.filter(m=>m.delta<=-5).slice(0,10))
    issues.push(issue('rank-drop','high',r.url||r.keyword,
      `Rank drop: "${r.keyword}" ${r.previous} → ${r.position}${r.location?` in ${r.location}`:''}`,
      `${r.keyword} — position ${r.previous} → ${r.position}, URL ${r.url||'—'}, date ${r.date||'—'} (user import)`,
      'A sharp drop can mean a technical regression, stronger competitor, or SERP change.',
      'Audit the ranking URL, check indexability/canonical, refresh content and internal links.',
      ['Audit the URL.','Compare SERP intent/features.','Refresh + internal links.','Re-import next check.'],
      'Next rank import shows recovery or a stable new position.'));
  return result('ranks','Rank import tracker (#63-66)',visMax?vis/visMax*100:100,
    {source:'user import (Mendserp does not scrape ranks)',keywords:rows.length,
     visibilityIndex:visMax?Math.round(vis/visMax*1000)/10:0,
     volumeWeighted:rows.some(r=>r.volume!=null)?'yes (supplied)':'no (equal weight)',
     top3:buckets['1']+buckets['2-3'],top10:buckets['1']+buckets['2-3']+buckets['4-10'],
     gridPoints:grid.length,serpFeatures:features.length},
    [{title:'Position buckets',headers:['Bucket','Keywords'],rows:Object.entries(buckets)},
     {title:'Biggest movers',headers:['Keyword','URL','Previous','Now','Delta','Location'],rows:movers.slice(0,30).map(r=>[r.keyword,r.url,r.previous,r.position,(r.delta>0?'+':'')+r.delta,r.location])},
     ...(features.length?[{title:'SERP features in import',headers:['Feature','Keywords'],rows:features}]:[]),
     ...(grid.length?[{title:'Local grid points',headers:['Keyword','Lat','Lng','Position'],rows:grid.slice(0,50).map(r=>[r.keyword,r.lat,r.lng,r.position])}]:[])],
    issues,{buckets,movers,features,grid});
}

// ------------------------------------- 67/68 clusters, 69 brief, 70 map
export function clusterKeywords(items,{serp=null}={}) {
  // items: strings or {keyword,url}; serp: {keyword:[urls]} for overlap mode.
  const kws=[...new Set(items.map(x=>typeof x==='string'?x:x.keyword).filter(Boolean))];
  const parent=new Map(kws.map(k=>[k,k]));
  const find=k=>parent.get(k)===k?k:(parent.set(k,find(parent.get(k))),parent.get(k));
  const union=(a,b)=>{const ra=find(a),rb=find(b);if(ra!==rb)parent.set(rb,ra);};
  for(let i=0;i<kws.length;i++)for(let j=i+1;j<kws.length;j++){
    let sim;
    if(serp){const A=new Set(serp[kws[i]]||[]),B=new Set(serp[kws[j]]||[]);
      sim=A.size&&B.size?[...A].filter(x=>B.has(x)).length/Math.min(A.size,B.size):0;
      if(sim>=0.3)union(kws[i],kws[j]);
    }else{const A=new Set(tokens(kws[i])),B=new Set(tokens(kws[j]));
      sim=A.size&&B.size?[...A].filter(x=>B.has(x)).length/Math.min(A.size,B.size):0;
      if(sim>=0.5)union(kws[i],kws[j]);}
  }
  const groups=new Map();
  for(const k of kws){const r=find(k);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(k);}
  const clusters=[...groups.values()].map(g=>({pillar:g.sort((a,b)=>a.length-b.length)[0],keywords:g.sort(),size:g.length}))
    .sort((a,b)=>b.size-a.size);
  return result('clusters',serp?'SERP-overlap keyword clusters (#68)':'Keyword clusters (#67)',100,
    {keywords:kws.length,clusters:clusters.length,mode:serp?'serp-overlap (supplied)':'token-overlap (local)'},
    [{title:'Clusters (one pillar page per cluster)',headers:['Pillar keyword','Keywords','All keywords'],
      rows:clusters.map(c=>[c.pillar,c.size,c.keywords.join('; ')])}],[],{clusters});
}
export function contentBrief(keyword,pages=[],{competitorHeadings=[]}={}) {
  const rel=pages.filter(p=>tokens(keyword).some(t=>(p.title+' '+p.text).toLowerCase().includes(t)));
  const headings=[...new Set([...rel.flatMap(p=>p.headings.map(h=>h.text)),...competitorHeadings])].slice(0,25);
  const questions=headings.filter(h=>/\?|^(how|what|why|when|where|which|who|can)\b/i.test(h));
  const brief={keyword,intent:/buy|price|cost|best|vs|review/i.test(keyword)?'commercial/transactional':'informational',
    existingPages:rel.map(p=>p.url),outline:['Direct answer (40-60 words)',...headings.slice(0,12),
      'FAQ (only real questions)','Sources / evidence','Internal links to related pages'],
    questions,entities:entitiesOf(rel.map(p=>p.text).join(' '),10),
    rules:['Write facts you can prove; MANUAL where unknown.','No invented volume, ratings, prices or reviews.',
      'One page, one intent.','Add schema only for visible content.']};
  return result('brief',`Content brief: ${keyword} (#69)`,100,
    {keyword,existingPages:rel.length,outlineSections:brief.outline.length,questions:questions.length},
    [{title:'Brief outline',headers:['#','Section'],rows:brief.outline.map((s,i)=>[i+1,s])},
     {title:'Existing related pages',headers:['URL'],rows:rel.map(p=>[p.url])}],[],{brief});
}
export function topicalMap(pages) {
  const topics=new Map();
  for(const p of pages)for(const e of entitiesOf(p.title+' '+p.headings.map(h=>h.text).join(' '),6)){
    const key=typeof e==='string'?e:e.name||e.term;if(!key)continue;
    if(!topics.has(key))topics.set(key,{topic:key,pages:new Set()});topics.get(key).pages.add(p.url);}
  const rows=[...topics.values()].map(t=>({topic:t.topic,pages:[...t.pages],count:t.pages.size}))
    .sort((a,b)=>b.count-a.count).slice(0,40);
  const gaps=rows.filter(r=>r.count===1);
  const issues=gaps.slice(0,10).map(g=>issue('topical-gap','medium',g.pages[0],
    `Thin topical coverage: "${g.topic}" has one page`,`${g.topic} — only ${g.pages[0]}`,
    'A single page rarely establishes topical depth; supporting pieces + internal links help engines and readers.',
    `Add 2-3 supporting pieces around "${g.topic}" and link them to/from ${g.pages[0]}.`,
    ['Pick sub-questions readers ask.','Write supporting pages with real facts.','Interlink pillar ↔ supporting.'],
    'Re-run topical-map: topic page count rises.'));
  return result('topical-map','Topical map + cluster gaps (#70)',healthOf(Math.max(rows.length,1),issues),
    {topics:rows.length,singlePageTopics:gaps.length},
    [{title:'Topics by coverage',headers:['Topic','Pages','URLs'],rows:rows.map(r=>[r.topic,r.count,r.pages.slice(0,4).join(', ')])}],
    issues,{topics:rows});
}
export function competitorContentGap(pages,competitorPages) {
  const mine=new Set(pages.flatMap(p=>tokens(p.title+' '+p.headings.map(h=>h.text).join(' '))));
  const theirs=countBy(competitorPages.flatMap(p=>tokens(p.title+' '+p.headings.map(h=>h.text).join(' '))),x=>x)
    .filter(([t])=>!mine.has(t)).slice(0,40);
  const myTypes=new Set(pages.flatMap(p=>p.schemaTypes||[]));
  const theirTypes=[...new Set(competitorPages.flatMap(p=>p.schemaTypes||[]))].filter(t=>!myTypes.has(t));
  return result('content-gap','Competitor content gap (#72)',100,
    {yourPages:pages.length,competitorPages:competitorPages.length,gapTerms:theirs.length,schemaGaps:theirTypes.length},
    [{title:'Topics competitor covers that you do not (their headings)',headers:['Term','Mentions'],rows:theirs},
     {title:'Schema types they use that you do not',headers:['Type'],rows:theirTypes.map(t=>[t])}],
    theirs.slice(0,5).map(([t,n])=>issue('content-gap','medium','competitor-gap',
      `Content gap topic: "${t}" (${n} competitor heading mentions)`,`Term "${t}" absent from your titles/headings`,
      'A topic competitors cover and you do not is a candidate page — if it fits your audience.',
      `Decide if "${t}" serves your readers; if yes, write a better, evidence-backed page.`,
      ['Check intent.','Brief it (intel brief).','Publish + internal links.'],'Re-run content-gap: term covered.')),
    {gapTerms:theirs.map(([term,mentions])=>({term,mentions})),schemaGaps:theirTypes});
}

// ------------------------------- 74/75 citations, 76 prompt library
const POS=['best','great','excellent','reliable','trusted','recommended','popular','leading','fast','easy','affordable','quality'];
const NEG=['bad','poor','scam','avoid','expensive','slow','unreliable','complaint','problem','worst','fake','broken'];
export const sentimentOf=text=>{const t=' '+String(text||'').toLowerCase()+' ';
  const p=POS.filter(w=>t.includes(w)).length,n=NEG.filter(w=>t.includes(w)).length;
  return p>n?'positive':n>p?'negative':'neutral';};
export function parseCitations(text){return rowsFromCsv(text).map(r=>({
  prompt:pick(r,'prompt','query','question'),engine:pick(r,'engine','model','platform','source_engine'),
  brand:pick(r,'brand','mentioned_brand','company'),citedUrl:pick(r,'cited_url','citation_url','url','source_url'),
  answer:pick(r,'answer','response','text'),date:pick(r,'date','checked_at'),
  position:num(pick(r,'position','rank')),sentiment:pick(r,'sentiment'),
})).filter(r=>r.brand||r.citedUrl||r.answer);}
export function analyzeCitations(rows,{brand='',domain=''}={}) {
  const enriched=rows.map(r=>({...r,sentiment:r.sentiment||sentimentOf(r.answer),
    isYou:brand&&r.brand.toLowerCase()===brand.toLowerCase()||domain&&hostOf(r.citedUrl)===hostOf(domain)}));
  const brands=countBy(enriched,r=>r.brand||hostOf(r.citedUrl));
  const sources=countBy(enriched,r=>hostOf(r.citedUrl));
  const engines=countBy(enriched,r=>r.engine||'(unspecified)');
  const you=enriched.filter(r=>r.isYou);
  const sov=pct(you.length,enriched.length);
  const issues=[];
  if(enriched.length&&you.length===0)issues.push(issue('ai-absent','high','citations',
    `Brand absent from all ${enriched.length} imported AI answers/citations`,
    `0/${enriched.length} rows mention ${brand||domain} (user import / API sample)`,
    'If AI answers never cite you, that discovery channel is closed until content/entity signals improve.',
    'Publish direct-answer pages for the tracked prompts, fix citability, earn third-party mentions.',
    ['Run intel citability.','Brief gap prompts.','Earn listings/reviews on cited sources.','Re-import next sample.'],
    'Next citation import shows mentions/citations.'));
  for(const r of enriched.filter(x=>x.isYou&&x.sentiment==='negative').slice(0,5))
    issues.push(issue('ai-negative','medium',r.citedUrl||r.prompt,
      `Negative AI mention on ${r.engine||'engine'}: "${r.prompt}"`,
      `${r.engine} — ${String(r.answer).slice(0,180)}`,
      'Negative AI descriptions influence buyers before they visit you.',
      'Fix the underlying fact/service issue; publish a clear fact page; correct third-party sources.',
      ['Verify the claim.','Fix source facts.','Re-sample the prompt.'],'Re-import: sentiment neutral/positive.'));
  return result('citations','AI citation import share-of-voice (#74-75)',sov,
    {source:'user import / API sample — not consumer-UI truth',rows:enriched.length,
     shareOfVoicePct:sov,yourMentions:you.length,engines:engines.length,sources:sources.length},
    [{title:'Share of voice by brand/domain',headers:['Brand/domain','Mentions','Share %'],rows:brands.map(([b,n])=>[b,n,pct(n,enriched.length)])},
     {title:'Cited sources',headers:['Domain','Citations'],rows:sources.slice(0,30)},
     {title:'By engine',headers:['Engine','Rows'],rows:engines},
     {title:'Your sentiment',headers:['Sentiment','Rows'],rows:countBy(you,r=>r.sentiment)}],
    issues,{brands:brands.map(([name,mentions])=>({name,mentions})),sources:sources.map(([domain,citations])=>({domain,citations}))});
}
export function promptLibrary({brand='your brand',topic='your topic',location='',competitors=[]}={}) {
  const L=location?` in ${location}`:'';
  const prompts=[
    ['informational',`What is ${topic}?`],['informational',`How does ${topic} work?`],
    ['informational',`How to choose ${topic}${L}?`],['commercial',`Best ${topic}${L}`],
    ['commercial',`${topic} reviews and alternatives`],['transactional',`Where to buy ${topic}${L}?`],
    ['transactional',`${topic} price${L}`],['branded',`Is ${brand} good?`],
    ['branded',`${brand} reviews`],['branded',`${brand} pricing`],
    ...competitors.flatMap(c=>[['commercial',`${brand} vs ${c}`],['commercial',`${c} alternatives`]]),
    ['local',`${topic} near me`],['problem',`Common ${topic} problems and fixes`],
  ].map(([intent,prompt])=>({intent,prompt}));
  return result('prompt-library','Prompt library generator (#76)',100,
    {prompts:prompts.length,brand,topic,note:'Run via BYOK prompts or your tracker; API answers differ from consumer UI.'},
    [{title:'Prompts by intent',headers:['Intent','Prompt'],rows:prompts.map(p=>[p.intent,p.prompt])}],[],{prompts});
}

// -------------------------------- 79/80 analytics, 81 reviews, 83 feed
export function parseAnalytics(text){return rowsFromCsv(text).map(r=>({
  page:pick(r,'page','landing_page','page_path','url'),sessions:num(pick(r,'sessions','users','active_users')),
  engaged:num(pick(r,'engaged_sessions','engaged')),conversions:num(pick(r,'conversions','key_events','events')),
  revenue:num(pick(r,'revenue','total_revenue','purchase_revenue')),source:pick(r,'source','session_source','channel'),
})).filter(r=>r.page);}
export function analyzeAnalytics(rows){
  const enriched=rows.map(r=>({...r,convRate:r.sessions&&r.conversions!=null?pct(r.conversions,r.sessions):null,
    revenuePerSession:r.sessions&&r.revenue!=null?Math.round(r.revenue/r.sessions*100)/100:null}))
    .sort((a,b)=>(b.revenue??b.conversions??b.sessions??0)-(a.revenue??a.conversions??a.sessions??0));
  const ai=rows.filter(r=>/chatgpt|perplexity|claude|gemini|copilot|ai/i.test(r.source));
  const issues=[];
  for(const r of enriched.filter(x=>x.sessions>=100&&x.conversions===0).slice(0,5))
    issues.push(issue('traffic-no-conversion','medium',r.page,
      `${r.page}: ${r.sessions} sessions, 0 conversions (supplied data)`,
      `${r.page} — sessions ${r.sessions}, conversions 0, source ${r.source||'—'}`,
      'Traffic without conversion usually means intent mismatch or a weak next step.',
      'Align page intent, add a clear CTA/proof, check tracking actually fires.',
      ['Verify conversion tracking.','Match CTA to intent.','Add proof/FAQ.'],'Next export: conversions > 0.'));
  return result('analytics','Analytics import + content ROI (#79-80)',100,
    {source:'user import (GA4/analytics CSV)',pages:rows.length,
     sessions:rows.reduce((s,r)=>s+(r.sessions||0),0),
     conversions:rows.reduce((s,r)=>s+(r.conversions||0),0),
     revenue:rows.some(r=>r.revenue!=null)?rows.reduce((s,r)=>s+(r.revenue||0),0):'not supplied',
     aiReferralSessions:ai.reduce((s,r)=>s+(r.sessions||0),0)},
    [{title:'Pages by supplied value',headers:['Page','Sessions','Conversions','Conv %','Revenue','Revenue/session'],
      rows:enriched.slice(0,30).map(r=>[r.page,r.sessions??'—',r.conversions??'—',r.convRate??'—',r.revenue??'—',r.revenuePerSession??'—'])}],
    issues,{rows:enriched});
}
export function analyzeReviews(text){
  const rows=rowsFromCsv(text).map(r=>({rating:num(pick(r,'rating','stars','score')),
    text:pick(r,'review','text','comment','content'),date:pick(r,'date','created_at'),
    source:pick(r,'source','platform')})).filter(r=>r.rating!=null||r.text);
  const rated=rows.filter(r=>r.rating!=null);
  const avg=rated.length?Math.round(rated.reduce((s,r)=>s+r.rating,0)/rated.length*100)/100:null;
  const themes=countBy(rows.flatMap(r=>tokens(r.text)),x=>x).slice(0,20);
  const issues=[];
  for(const r of rows.filter(x=>x.rating!=null&&x.rating<=2).slice(0,5))
    issues.push(issue('negative-review','medium',r.source||'reviews',
      `${r.rating}-star review needs a response`,`${r.date} ${r.source}: ${String(r.text).slice(0,180)}`,
      'Unanswered negative reviews hurt local trust and conversion.',
      'Reply politely, fix the root cause, invite the customer back — never buy/fake reviews.',
      ['Respond within 24h.','Fix root cause.','Ask happy customers honestly for reviews.'],
      'Next import: average rating rises, negatives answered.'));
  return result('reviews','Review import analyser (#81)',avg?avg/5*100:100,
    {source:'user import',reviews:rows.length,averageRating:avg??'—',
     fiveStar:rows.filter(r=>r.rating>=5).length,lowStar:rows.filter(r=>r.rating<=2).length},
    [{title:'Rating distribution',headers:['Stars','Reviews'],rows:countBy(rated,r=>String(Math.round(r.rating)))},
     {title:'Review themes (words)',headers:['Word','Mentions'],rows:themes}],issues,{rows,themes});
}
export function analyzeFeed(text){
  const isXml=/^\s*</.test(text);
  let items=[];
  if(isXml){items=[...text.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(m=>{
    const g=t=>(m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`,'i'))||[])[1]?.replace(/<!\[CDATA\[|\]\]>/g,'').trim()||'';
    return {id:g('g:id')||g('id'),title:g('title'),link:g('link'),price:g('g:price')||g('price'),
      availability:g('g:availability')||g('availability'),image:g('g:image_link')||g('image_link')};});}
  else items=rowsFromCsv(text).map(r=>({id:pick(r,'id','sku'),title:pick(r,'title','name'),
    link:pick(r,'link','url'),price:pick(r,'price'),availability:pick(r,'availability'),
    image:pick(r,'image_link','image','image_url')}));
  const issues=[];
  const seen=new Map();
  for(const it of items){
    const miss=['id','title','link','price','availability','image'].filter(k=>!it[k]);
    if(miss.length)issues.push(issue('feed-missing-field','high',it.id||it.title||'feed item',
      `Feed item missing ${miss.join(', ')}`,`${it.id||it.title} — missing ${miss.join(', ')}`,
      'Merchant feeds reject items missing required attributes.',
      `Add real ${miss.join(', ')} values from your catalogue — never invent price/availability.`,
      ['Fix catalogue source.','Regenerate feed.','Re-validate.'],'Re-run feed: no missing fields.'));
    if(it.id&&seen.has(it.id))issues.push(issue('feed-duplicate-id','high',it.id,
      `Duplicate feed id ${it.id}`,`id ${it.id} appears more than once`,'Duplicate ids cause feed rejection/overwrites.',
      'Make every product id unique and stable.',['Dedupe catalogue.','Regenerate.'],'Re-run: unique ids.'));
    seen.set(it.id,1);
    if(it.availability&&!/in stock|out of stock|preorder|backorder/i.test(it.availability))
      issues.push(issue('feed-availability','medium',it.id||it.title,
        `Unusual availability "${it.availability}"`,`${it.id} availability=${it.availability}`,
        'Merchant systems expect standard availability values.',
        'Use in stock / out of stock / preorder / backorder.',['Map values.','Regenerate.'],'Re-run: standard values.'));
  }
  return result('feed','Product feed validator (#83)',healthOf(Math.max(items.length,1),issues),
    {items:items.length,format:isXml?'xml':'csv',issues:issues.length},
    [{title:'Feed items',headers:['ID','Title','Price','Availability'],rows:items.slice(0,30).map(i=>[i.id,i.title,i.price,i.availability])}],
    issues,{items});
}

// ------------------------------------------- 85-92 generators + robots
export function generateFiles(pages,{base='https://example.com',siteName='Your Site',brand='',locales=[]}={}) {
  const origin=base.replace(/\/$/,'');
  const abs=u=>/^https?:/i.test(u)?u:origin+(u.startsWith('/')?u:'/'+u);
  const urls=pages.map(p=>abs(p.url));
  const sitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u=>`  <url><loc>${escXml(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
  const chunks=[];for(let i=0;i<urls.length;i+=50000)chunks.push(urls.slice(i,i+50000));
  const sitemapIndex=`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chunks.map((_,i)=>`  <sitemap><loc>${origin}/sitemap-${i+1}.xml</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`;
  const imageSitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${pages.filter(p=>p.images?.length).map(p=>`  <url><loc>${escXml(abs(p.url))}</loc>${p.images.filter(i=>i.src).map(i=>`<image:image><image:loc>${escXml(abs(i.src))}</image:loc>${i.alt?`<image:title>${escXml(i.alt)}</image:title>`:''}</image:image>`).join('')}</url>`).join('\n')}\n</urlset>\n`;
  const videoPages=pages.filter(p=>/youtube\.com|youtu\.be|vimeo\.com|<video/i.test(p.text||'')||p.schemaTypes?.includes('VideoObject'));
  const videoSitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${videoPages.map(p=>`  <url><loc>${escXml(abs(p.url))}</loc><video:video><video:title>${escXml(p.title||'MANUAL title')}</video:title><video:description>${escXml(p.description||'MANUAL description')}</video:description></video:video></url>`).join('\n')}\n</urlset>\n`;
  const newsPages=pages.filter(p=>p.datePublished);
  const newsSitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${newsPages.map(p=>`  <url><loc>${escXml(abs(p.url))}</loc><news:news><news:publication><news:name>${escXml(siteName)}</news:name><news:language>${escXml(p.lang||'en')}</news:language></news:publication><news:publication_date>${escXml(p.datePublished)}</news:publication_date><news:title>${escXml(p.title||'')}</news:title></news:news></url>`).join('\n')}\n</urlset>\n`;
  const robots=`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
  const breadcrumbs=pages.map(p=>{const parts=pathOf(p.url).split('/').filter(Boolean);
    return {url:abs(p.url),schema:{'@context':'https://schema.org','@type':'BreadcrumbList',
      itemListElement:[{ '@type':'ListItem',position:1,name:'Home',item:origin+'/'},
        ...parts.map((seg,i)=>({'@type':'ListItem',position:i+2,
          name:seg.replace(/[-_]+/g,' '),item:origin+'/'+parts.slice(0,i+1).join('/')+'/'}))]}};});
  const faq=[];
  for(const p of pages){const qs=p.headings.filter(h=>h.text.includes('?'));
    for(const q of qs){const para=p.paragraphs.find(x=>x.length>40);
      if(para)faq.push({page:p.url,question:q.text,answer:para});}}
  const faqSchema=faq.length?{'@context':'https://schema.org','@type':'FAQPage',
    mainEntity:faq.map(f=>({'@type':'Question',name:f.question,
      acceptedAnswer:{'@type':'Answer',text:f.answer}}))}:null;
  const hreflang=locales.length?pages.map(p=>({url:abs(p.url),
    tags:locales.map(l=>`<link rel="alternate" hreflang="${l}" href="${origin}/${l}${pathOf(p.url)}">`).join('\n')})):[];
  const factSheet=`# ${brand||siteName} — fact sheet\n\nMANUAL: one-line description with proof.\n\n## Pages\n${pages.map(p=>`- [${p.title||p.url}](${abs(p.url)})${p.description?` — ${p.description}`:''}`).join('\n')}\n\n## Facts to verify before publishing\n- Founded / location / contact: MANUAL\n- Pricing / ratings / reviews: only real, sourced values\n`;
  const llmsFull=`# ${siteName}\n\n${pages.map(p=>`## ${p.title||p.url}\nURL: ${abs(p.url)}\n${p.description||''}\n${(p.paragraphs||[]).slice(0,3).join('\n')}`).join('\n\n')}\n`;
  const files=[
    {path:'mendserp-fixes/sitemap.xml',content:sitemap,why:'Sitemap from real pages (#91)'},
    {path:'mendserp-fixes/sitemap-index.xml',content:sitemapIndex,why:'Sitemap index splitter (#91)'},
    {path:'mendserp-fixes/image-sitemap.xml',content:imageSitemap,why:'Image sitemap (#86)'},
    {path:'mendserp-fixes/video-sitemap.xml',content:videoSitemap,why:'Video sitemap (#85)'},
    {path:'mendserp-fixes/news-sitemap.xml',content:newsSitemap,why:'News sitemap (#87)'},
    {path:'mendserp-fixes/robots.txt',content:robots,why:'Robots generator (#90) — review AI-bot policy'},
    {path:'mendserp-fixes/breadcrumbs.json',content:JSON.stringify(breadcrumbs,null,2)+'\n',why:'Breadcrumb schema (#88)'},
    ...(faqSchema?[{path:'mendserp-fixes/faq-schema.json',content:JSON.stringify(faqSchema,null,2)+'\n',why:'FAQ schema from existing Q/A (#89)'}]:[]),
    ...(hreflang.length?[{path:'mendserp-fixes/hreflang.json',content:JSON.stringify(hreflang,null,2)+'\n',why:'Hreflang tags (#92)'}]:[]),
    {path:'mendserp-fixes/brand-fact-sheet.md',content:factSheet,why:'Brand fact sheet (#78)'},
    {path:'mendserp-fixes/llms-full.txt',content:llmsFull,why:'llms-full from real page text (#78)'},
  ];
  return result('generate','Generators (#78, #85-92)',100,
    {files:files.length,pages:pages.length,faqPairs:faq.length,videoPages:videoPages.length,newsPages:newsPages.length},
    [{title:'Generated files (dry-run; --write creates under mendserp-fixes/, never overwrites)',
      headers:['File','Why','Bytes'],rows:files.map(f=>[f.path,f.why,f.content.length])}],
    [],{files,faq,breadcrumbs});
}
export function robotsTest(robotsTxt,url,agent='Googlebot'){
  const groups=[];let cur=null;
  for(const line of String(robotsTxt||'').split(/\r?\n/)){
    const m=line.replace(/#.*/,'').match(/^\s*([^:]+):\s*(.*)$/);if(!m)continue;
    const k=m[1].trim().toLowerCase(),v=m[2].trim();
    if(k==='user-agent'){cur={agents:[v.toLowerCase()],rules:[]};groups.push(cur);}
    else if(cur&&(k==='allow'||k==='disallow'))cur.rules.push({type:k,path:v});
  }
  const path=pathOf(url);
  const match=(pattern)=>{if(!pattern)return false;
    const re=new RegExp('^'+pattern.replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\\\$$/,'$'));
    return re.test(path);};
  const applicable=groups.filter(g=>g.agents.includes(agent.toLowerCase())||g.agents.includes('*'));
  const specific=applicable.filter(g=>g.agents.includes(agent.toLowerCase()));
  const use=specific.length?specific:applicable;
  let best=null;
  for(const g of use)for(const r of g.rules)if(match(r.path)&&(!best||r.path.length>best.path.length))best=r;
  const allowed=!best||best.type==='allow';
  return result('robots-test','Robots.txt tester (#90)',allowed?100:0,
    {url,agent,allowed:allowed?'yes':'no',matchedRule:best?`${best.type}: ${best.path}`:'none'},
    [{title:'Verdict',headers:['URL','Agent','Allowed','Matched rule'],rows:[[url,agent,allowed?'YES':'NO',best?`${best.type}: ${best.path}`:'—']]}],
    allowed?[]:[issue('robots-blocked','critical',url,`${agent} blocked from ${path}`,
      `Matched ${best.type}: ${best.path}`,'Blocked pages cannot be crawled/indexed by that agent.',
      'Remove or narrow the Disallow rule if this page should rank.',
      ['Edit robots.txt.','Re-test.','Request indexing.'],'robots-test returns YES.')],
    {allowed,best});
}

// ---------------- 71,73,77,82,84,93-99 site suite + 100 roadmap
const pixelWidth=s=>[...String(s||'')].reduce((n,c)=>n+(/[ilj.,:;| ]/.test(c)?4:/[mwMW]/.test(c)?13:/[A-Z]/.test(c)?9:7),0);
export function analyzeSuite(pages,{now=new Date(),brand=''}={}) {
  const issues=[];
  // 71 refresh queue: old + thin + no date
  const refresh=pages.map(p=>{const age=p.dateModified||p.datePublished?
      Math.round((now-new Date(p.dateModified||p.datePublished))/86400000):null;
    const score=(age>365?40:age>180?25:age==null?15:0)+(p.wordCount<300?30:p.wordCount<600?15:0)+(!p.author?10:0);
    return {url:p.url,ageDays:age,words:p.wordCount,score};}).sort((a,b)=>b.score-a.score);
  for(const r of refresh.filter(x=>x.score>=50).slice(0,10))
    issues.push(issue('content-refresh','medium',r.url,`Refresh candidate ${r.url} (score ${r.score})`,
      `age ${r.ageDays??'unknown'}d, ${r.words} words`,'Stale/thin pages decay in search and AI answers.',
      'Update facts, expand to fully answer intent, add internal links, set a real modified date.',
      ['Verify facts.','Expand/clarify.','Interlink.','Re-audit.'],'Refresh score drops.'));
  // 73 entity/brand consistency
  const names=countBy(pages.flatMap(p=>(p.jsonLd||[]).flatMap(o=>{
    const arr=Array.isArray(o)?o:[o];return arr.flatMap(x=>[x?.name,x?.publisher?.name,x?.author?.name].filter(Boolean));})),x=>x);
  if(names.length>1)issues.push(issue('entity-inconsistent','medium','site',
    `Multiple entity names in schema: ${names.map(n=>n[0]).join(', ')}`,
    names.map(([n,c])=>`${n}×${c}`).join('; '),'Inconsistent entity naming weakens brand understanding in search/AI.',
    'Use one canonical brand name everywhere; add sameAs to official profiles.',
    ['Pick canonical name.','Update schema/templates.','Add sameAs.'],'Suite shows one entity name.'));
  // 77 extractability
  const extract=pages.map(p=>{let s=0;const first=p.paragraphs[0]||'';
    if(first.split(/\s+/).length>=25&&first.split(/\s+/).length<=80)s+=30;
    if(p.headings.some(h=>h.text.includes('?')))s+=20;
    if(/<table|<ul|<ol/i.test(p.html||''))s+=20;
    if(p.schemaTypes?.length)s+=15;if(p.author)s+=15;
    return {url:p.url,score:s};});
  for(const r of extract.filter(x=>x.score<50).slice(0,10))
    issues.push(issue('answer-extractability','medium',r.url,
      `Low answer extractability ${r.score}/100 on ${r.url}`,`score ${r.score}: direct answer/question headings/list-table/schema/author signals`,
      'AI/search extractors prefer a clear direct answer, structure and provenance.',
      'Add a 40-60 word direct answer, question headings, a list/table where truthful, schema and author.',
      ['Direct answer first.','Structure with headings/list.','Schema + author.'],'Extractability ≥50.'));
  // 82 NAP consistency (phones/emails found on pages)
  const phones=countBy(pages.flatMap(p=>p.text.match(/\+?\d[\d\s-]{7,}\d/g)||[]),x=>x.replace(/[\s-]/g,''));
  const emails=countBy(pages.flatMap(p=>p.text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g)||[]),x=>x.toLowerCase());
  if(phones.length>2)issues.push(issue('nap-inconsistent','medium','site',
    `${phones.length} different phone numbers across pages`,phones.map(([n,c])=>`${n}×${c}`).join('; '),
    'Inconsistent NAP confuses local search and customers.','Use one canonical phone/address format everywhere.',
    ['Pick canonical NAP.','Update templates/footer/schema.'],'Suite shows one phone.'));
  // 84 merchant consistency: Product schema price/availability present
  const products=pages.filter(p=>p.schemaTypes?.includes('Product'));
  for(const p of products){const s=JSON.stringify(p.jsonLd);
    if(!/price/i.test(s)||!/availability/i.test(s))
      issues.push(issue('merchant-listing','high',p.url,'Product schema missing price/availability',
        `${p.url} Product schema without ${!/price/i.test(s)?'price ':''}${!/availability/i.test(s)?'availability':''}`,
        'Merchant listings need truthful price + availability.','Add real offers.price/priceCurrency/availability from catalogue.',
        ['Use catalogue values.','Validate schema.'],'Suite passes.'));}
  // 93 snippet, 94 social, 95 manifest/favicon, 96 assets, 97 mixed, 98 params, 99 pagination
  const snippets=pages.map(p=>({url:p.url,titlePx:pixelWidth(p.title),descPx:pixelWidth(p.description),
    title:p.title||'',description:p.description||''}));
  for(const s of snippets){if(s.titlePx>580)issues.push(issue('snippet-title-wide','low',s.url,
      `Title likely truncated (~${s.titlePx}px > 580px)`,`"${s.title}"`,
      'Truncated titles lose the keyword/benefit at the end.','Shorten title, front-load the important words.',
      ['Rewrite ≤60 chars.','Re-check.'],'Title ≤580px.'));
    if(s.descPx>920)issues.push(issue('snippet-desc-wide','low',s.url,
      `Description likely truncated (~${s.descPx}px > 920px)`,`"${s.description}"`,
      'Truncated descriptions lose the call to action.','Keep description 50-160 chars.',
      ['Rewrite.','Re-check.'],'Description ≤920px.'));}
  for(const p of pages){const html=p.html||'';
    if(html&&!/property=["']og:image/i.test(html))issues.push(issue('social-preview','medium',p.url,
      'Missing og:image social preview',`${p.url} has no og:image`,'Shared links without an image get fewer clicks.',
      'Add a real 1200×630 og:image + og:title/description + twitter:card.',
      ['Create image.','Add tags.','Validate share preview.'],'Suite passes.'));
    if(html&&!/rel=["']manifest/i.test(html))issues.push(issue('manifest-missing','low',p.url,
      'No web app manifest',`${p.url} has no rel=manifest`,'Manifest improves installability/branding on mobile.',
      'Add manifest.json with name, icons, theme_color.',['Create manifest.','Link it.'],'Suite passes.'));
    const fonts=(html.match(/fonts\.googleapis|@font-face/gi)||[]).length;
    const scripts=(html.match(/<script[^>]+src=/gi)||[]).length;
    const styles=(html.match(/<link[^>]+stylesheet/gi)||[]).length;
    if(scripts+styles>25||fonts>3)issues.push(issue('asset-bloat','medium',p.url,
      `Asset bloat: ${scripts} scripts, ${styles} stylesheets, ${fonts} font loads`,
      `${p.url} scripts=${scripts} styles=${styles} fonts=${fonts}`,
      'Many assets slow LCP/INP, especially on mobile.','Bundle/defer, subset fonts, remove unused assets.',
      ['Measure CWV.','Defer/remove.','Re-measure.'],'CWV lab improves.'));
    const mixed=[...html.matchAll(/(?:src|href)=["']http:\/\/[^"']+/gi)].map(m=>m[0]);
    if(/^https:/i.test(p.url)&&mixed.length)issues.push(issue('mixed-content','high',p.url,
      `${mixed.length} insecure http:// resource(s) on HTTPS page`,mixed.slice(0,3).join('; '),
      'Mixed content is blocked/downgraded by browsers.','Serve every resource over HTTPS.',
      ['Replace http:// with https://.','Test page.'],'No mixed content.'));
    const params=pages.flatMap(x=>x.anchors||[]).map(a=>a.href).filter(h=>/[?&](utm_|sort=|filter=|color=|size=|page=)/i.test(h||''));
    // (counted once below via summary; per-page param issue:)
    const own=(p.anchors||[]).filter(a=>/[?&](sort=|filter=|color=|size=)/i.test(a.href||''));
    if(own.length>=5)issues.push(issue('faceted-params','medium',p.url,
      `${own.length} faceted/filter links may create crawl traps`,own.slice(0,3).map(a=>a.href).join('; '),
      'Faceted URLs multiply near-duplicates and waste crawl budget.',
      'Canonicalize facets to category, noindex/robots-manage parameters, link only valuable facets.',
      ['Map parameters.','Canonical rules.','Re-crawl.'],'Crawl shows controlled facets.'));
    if(/rel=["'](next|prev)/i.test(html)&&!/canonical/i.test(html))
      issues.push(issue('pagination-canonical','medium',p.url,'Paginated page without canonical',
        `${p.url} has rel next/prev, no canonical`,'Pagination without canonicals can dilute indexing.',
        'Self-canonical each paginated page; keep crawlable next links.',
        ['Add canonical.','Check series.'],'Suite passes.'));
  }
  const health=healthOf(Math.max(pages.length,1),issues);
  return result('suite','Suite depth (#71,73,77,82,84,93-99)',health,
    {pages:pages.length,issues:issues.length,refreshCandidates:refresh.filter(r=>r.score>=50).length,
     avgExtractability:extract.length?Math.round(extract.reduce((s,r)=>s+r.score,0)/extract.length):0,
     entityNames:names.length,phones:phones.length,emails:emails.length,productPages:products.length},
    [{title:'Content refresh queue',headers:['URL','Age days','Words','Score'],rows:refresh.slice(0,20).map(r=>[r.url,r.ageDays??'unknown',r.words,r.score])},
     {title:'Answer extractability',headers:['URL','Score'],rows:extract.slice(0,20).map(r=>[r.url,r.score])},
     {title:'SERP snippet pixel width',headers:['URL','Title px','Description px'],rows:snippets.slice(0,20).map(s=>[s.url,s.titlePx,s.descPx])},
     {title:'Entity names in schema',headers:['Name','Pages'],rows:names}],
    issues,{refresh,extract,snippets,entities:names,phones,emails});
}
export function roadmap(issues,{owner=''}={}) {
  const effort=id=>/template|snippet|social|manifest|robots|sitemap|schema|faq|breadcrumb/.test(id)?'S':
    /content|refresh|gap|link|entity|nap|merchant|feed/.test(id)?'M':'L';
  const impact=s=>s==='critical'?100:s==='high'?80:s==='medium'?50:25;
  const tasks=(issues||[]).map((raw,n)=>{ const i=enrichIssueGuide({...raw}); return {id:`JOB-${n+1}`,check:i.id,severity:i.severity,page:i.page,
    task:i.problem,problem:i.problem,evidence:i.evidence||'',why:i.why,exactSolution:i.exactSolution,
    solution:i.solution,codeExample:i.codeExample,beginnerSteps:i.beginnerSteps,steps:i.beginnerSteps,guide:i.guide,
    effort:effort(i.id),impact:impact(i.severity),
    priority:Math.round(impact(i.severity)/(effort(i.id)==='S'?1:effort(i.id)==='M'?2:3)),
    horizon:impact(i.severity)>=80?'0-30 days':impact(i.severity)>=50?'31-60 days':'61-90 days',
    owner:owner||'MANUAL',status:'todo',verify:i.verify}; })
    .sort((a,b)=>b.priority-a.priority);
  const csv='id,check,severity,page,task,problem,evidence,why,exact_solution,beginner_steps,code_example,code_language,effort,impact,priority,horizon,owner,status,verify\n'+
    tasks.map(t=>[t.id,t.check,t.severity,t.page,t.task,t.problem,t.evidence,t.why,t.exactSolution,
      t.beginnerSteps.map((s,n)=>`${n+1}. ${s}`).join('\n'),t.codeExample.code,t.codeExample.language,
      t.effort,t.impact,t.priority,t.horizon,t.owner,t.status,t.verify]
      .map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n')+'\n';
  return result('roadmap','Roadmap + task board (#100)',100,
    {tasks:tasks.length,quickWins:tasks.filter(t=>t.effort==='S'&&t.impact>=50).length,
     horizon30:tasks.filter(t=>t.horizon.startsWith('0')).length},
    [{title:'Prioritized roadmap (impact ÷ effort)',headers:['ID','Horizon','Severity','Effort','Impact','Task','Page'],
      rows:tasks.slice(0,50).map(t=>[t.id,t.horizon,t.severity,t.effort,t.impact,t.task,t.page])}],
    (issues||[]).map(i=>enrichIssueGuide({...i})),{tasks,taskCsv:csv});
}
export function analyzeAllSuite(pages,opts={}) {
  const suite=analyzeSuite(pages,opts);
  const templates=analyzeTemplates(pages,opts.auditPages||null);
  const topical=topicalMap(pages);
  const clusters=clusterKeywords(pages.flatMap(p=>[p.title,...p.headings.map(h=>h.text)]).filter(Boolean));
  const gen=generateFiles(pages,opts);
  const road=roadmap([...suite.issues,...templates.issues,...topical.issues]);
  const parts=[suite,templates,topical,clusters,gen,road];
  return result('suite-all','Mendserp Suite — 100-function surface (v1.6)',
    Math.round(parts.reduce((s,p)=>s+p.health,0)/parts.length),
    {functions:100,pages:pages.length,issues:road.tasks.length,quickWins:road.summary.quickWins,
     generatedFiles:gen.files.length,clusters:clusters.summary.clusters},
    parts.flatMap(p=>p.tables),parts.flatMap(p=>p.issues||[]),
    {parts:Object.fromEntries(parts.map(p=>[p.kind,p])),roadmap:road});
}
