// Ranklume core — original, zero-dependency SEO checks.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, dirname, basename, relative, resolve, sep } from 'node:path';

export const decode = s => (s||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").trim();
export const escapeHtml = s => String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const attrRe=new Map();
const attr=(tag,name)=>{let re=attrRe.get(name);if(!re){re=new RegExp(name+'\\s*=\\s*["\']([^"\']*)["\']','i');attrRe.set(name,re);}const m=tag.match(re);return m?decode(m[1]):null;};

// Run async work over items with a concurrency limit, preserving input order.
export async function mapLimit(items,limit,fn){
  const out=new Array(items.length);let next=0;
  const workers=Array.from({length:Math.max(1,Math.min(limit||8,items.length||1))},async()=>{
    while(next<items.length){const i=next++;out[i]=await fn(items[i],i);}
  });
  await Promise.all(workers);return out;
}

// In-memory cache for text fetches (robots.txt / sitemap.xml / llms.txt / pages),
// so repeat audits in one process never re-download the same URL.
const fetchCache=new Map();
export function clearFetchCache(){fetchCache.clear();}
export function fetchTextCached(url,{fetchImpl=globalThis.fetch}={}){
  if(!fetchCache.has(url)){
    fetchCache.set(url,(async()=>{
      try{const r=await fetchImpl(url,{redirect:'follow'});return r.ok?await r.text():null;}
      catch{return null;}
    })());
  }
  return fetchCache.get(url);
}
export const parseSitemapUrls=xml=>xml?[...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m=>decode(m[1])):[];

export function parseHtml(html){
  const get=(re)=>{const m=html.match(re);return m?decode(m[1].replace(/<[^>]+>/g,'')):null;};
  const metas=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]);
  const metaBy=(key,val)=>{for(const t of metas){if((attr(t,key)||'').toLowerCase()===val)return attr(t,'content');}return null;};
  const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]);
  const imgs=[...html.matchAll(/<img\b[^>]*>/gi)].map(m=>m[0]);
  const anchors=[...html.matchAll(/<a\b[^>]*>/gi)].map(m=>attr(m[0],'href')).filter(Boolean);
  const schemas=[...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
  let schemaValid=false, schemaTypes=[];
  const collectTypes=x=>{if(!x||typeof x!=='object')return;if(x['@type'])schemaTypes.push(...[].concat(x['@type']));for(const v of Object.values(x))if(v&&typeof v==='object')collectTypes(v);};
  for(const s of schemas){try{collectTypes(JSON.parse(s));schemaValid=true;}catch{}}
  schemaTypes=[...new Set(schemaTypes)];
  const head=(html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)||[])[1]||'';
  const renderBlocking=[...head.matchAll(/<script\b[^>]*>/gi)].map(m=>m[0])
    .filter(t=>!/application\/ld\+json/i.test(t)&&!/\b(async|defer)\b/i.test(t)&&!/type\s*=\s*["']module["']/i.test(t)).length;
  const hreflangs=links.filter(t=>(attr(t,'rel')||'').toLowerCase().includes('alternate')&&attr(t,'hreflang'))
    .map(t=>({lang:attr(t,'hreflang'),href:attr(t,'href')}));
  const faviconSizes=links.some(t=>{const rel=(attr(t,'rel')||'').toLowerCase();
    return rel.includes('apple-touch-icon')||(rel.includes('icon')&&(attr(t,'sizes')||/svg/i.test(attr(t,'type')||'')||/\.svg(\?|$)/i.test(attr(t,'href')||'')));});
  const bodyText=decode(html.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' '));
  const wordCount=bodyText?bodyText.split(/\s+/).filter(Boolean).length:0;
  return {
    title:get(/<title[^>]*>([\s\S]*?)<\/title>/i),
    description:metaBy('name','description'),
    viewport:metaBy('name','viewport'),
    robotsMeta:metaBy('name','robots'),
    ogTitle:metaBy('property','og:title'), ogDescription:metaBy('property','og:description'),
    ogImage:metaBy('property','og:image'), ogType:metaBy('property','og:type'),
    ogSiteName:metaBy('property','og:site_name'),
    twitterCard:metaBy('name','twitter:card'),
    canonical:(()=>{for(const t of links)if((attr(t,'rel')||'').toLowerCase().includes('canonical'))return attr(t,'href');return null;})(),
    favicon:links.some(t=>(attr(t,'rel')||'').toLowerCase().includes('icon')),
    lang:(()=>{const m=html.match(/<html\b[^>]*>/i);return m?attr(m[0],'lang'):null;})(),
    h1:[...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>decode(m[1].replace(/<[^>]+>/g,''))),
    headings:[...html.matchAll(/<h([1-6])\b/gi)].map(m=>+m[1]),
    images:imgs.length,
    imagesNoAlt:imgs.filter(t=>!attr(t,'alt')).length,
    imagesNoDimensions:imgs.filter(t=>!attr(t,'width')||!attr(t,'height')).length,
    anchors,
    schemaCount:schemas.length, schemaValid, schemaTypes,
    htmlBytes:Buffer.byteLength(html),
    renderBlocking, hreflangs, faviconSizes, wordCount,
    textLength:bodyText.length,
  };
}


// Plain-English help for every fix: why it matters, impact, and who does the work.
export const FIX_HELP={
  'title':{why:'The title is the headline search engines and AI assistants show for your page; without one, they guess.',impact:'high',effort:'manual'},
  'title-length':{why:'Titles that are too short say too little; titles that are too long get cut off in search results.',impact:'medium',effort:'manual'},
  'meta-description':{why:'The meta description is your free ad copy in search results; a good one earns the click.',impact:'high',effort:'manual'},
  'meta-description-length':{why:'Descriptions outside the sweet spot get truncated or ignored, wasting your chance to sell the click.',impact:'medium',effort:'manual'},
  'canonical':{why:'A canonical tells search engines which URL is the real one, so duplicate versions do not split your ranking.',impact:'high',effort:'auto'},
  'canonical-match':{why:'If the canonical points elsewhere, search engines may index that other page instead of this one.',impact:'high',effort:'manual'},
  'viewport':{why:'Without a viewport tag your page renders tiny on phones, and most visitors are on phones.',impact:'high',effort:'auto'},
  'lang':{why:'The lang attribute helps search engines, screen readers and translators know your page language.',impact:'low',effort:'auto'},
  'open-graph':{why:'Open Graph tags control how your link looks when shared; missing tags mean ugly, click-killing previews.',impact:'medium',effort:'auto'},
  'twitter-card':{why:'A Twitter card makes shared links show a rich preview instead of a bare URL.',impact:'low',effort:'auto'},
  'h1':{why:'One clear h1 tells visitors and search engines exactly what the page is about.',impact:'high',effort:'manual'},
  'heading-order':{why:'Skipped heading levels confuse screen readers and make your content structure harder for AI to parse.',impact:'medium',effort:'manual'},
  'image-alt':{why:'Alt text lets search engines and blind visitors understand your images; it also helps image search.',impact:'medium',effort:'manual'},
  'image-dimensions':{why:'Width and height stop the page jumping around while images load, which visitors and Google both dislike.',impact:'medium',effort:'manual'},
  'schema':{why:'Schema.org data helps search engines and AI assistants understand and cite your content correctly.',impact:'high',effort:'manual'},
  'robots-txt':{why:'robots.txt tells crawlers what they may index and where your sitemap lives.',impact:'medium',effort:'auto'},
  'sitemap':{why:'A sitemap helps search engines discover every page, especially new or deep ones.',impact:'high',effort:'auto'},
  'llms-txt':{why:'llms.txt helps AI assistants discover and cite your key pages — the AI-search equivalent of a sitemap.',impact:'medium',effort:'auto'},
  'favicon':{why:'A favicon makes your site recognisable in tabs, bookmarks and search results.',impact:'low',effort:'manual'},
  'indexable':{why:'A noindex tag hides this page from search entirely — usually by accident.',impact:'high',effort:'manual'},
  'https':{why:'HTTPS is a ranking signal and a trust signal; browsers warn visitors away from plain HTTP.',impact:'high',effort:'manual'},
  'broken-internal-links':{why:'Broken links waste crawl budget, frustrate visitors, and signal a neglected site.',impact:'high',effort:'manual'},
  'duplicate-titles':{why:'Identical titles make your own pages compete with each other and confuse search engines.',impact:'high',effort:'manual'},
  'duplicate-descriptions':{why:'Identical descriptions waste your search-result ad copy on every page but one.',impact:'medium',effort:'manual'},
  'page-weight':{why:'Heavy HTML slows first paint, especially on mobile networks; speed is a ranking and conversion factor everywhere.',impact:'medium',effort:'manual'},
  'render-blocking':{why:'Scripts in the head without async/defer freeze rendering until they download and run, hurting Core Web Vitals.',impact:'high',effort:'manual'},
  'hreflang':{why:'hreflang tells Google, Yandex and Baidu which language/region version to show; wrong codes send visitors to the wrong version.',impact:'medium',effort:'manual'},
  'favicon-sizes':{why:'Declared favicon sizes (or SVG/apple-touch-icon) keep your icon crisp in tabs, bookmarks, home screens and search results.',impact:'low',effort:'manual'},
  'schema-types':{why:'Named Schema.org types (Article, Product, LocalBusiness...) unlock rich results and help AI assistants classify and cite you.',impact:'high',effort:'manual'},
  'word-count':{why:'Very thin pages rarely satisfy search intent; depth that answers the query fully is what earns rankings and AI citations.',impact:'high',effort:'manual'},
  'internal-links':{why:'Internal links spread authority, help crawlers discover pages, and guide visitors to your important content.',impact:'high',effort:'manual'},
  'external-links':{why:'Linking to credible sources supports your claims (E-E-A-T) and helps engines place your page in its topic neighbourhood.',impact:'low',effort:'manual'},
  'robots-crawlers':{why:'If robots.txt blocks Googlebot, Bingbot, YandexBot or Baiduspider, that engine cannot index you at all — no ranking is possible there.',impact:'high',effort:'manual'},
};
export const enrichFix=c=>({...c,...(FIX_HELP[c.id]||{why:'Fixing this helps search engines and AI assistants understand your page.',impact:'medium',effort:'manual'})});
export const nextSteps=result=>result.topFixes.slice(0,3).map((c,i)=>
  `${i+1}. ${c.effort==='auto'?'Let Ranklume fix':'Fix'} **${c.id}**${c.pages&&c.pages>1?` (${c.pages} pages)`:''} — ${c.fix}`);

const C=(id,weight,pass,detail,fix)=>({id,weight,status:pass?'pass':'fail',detail,fix});
const normUrl=u=>{try{const x=new URL(u);x.hash='';x.search='';let s=x.toString();if(s.endsWith('/')&&x.pathname!=='/')s=s.slice(0,-1);return s;}catch{return (u||'').replace(/\/$/,'');}};

export function headingSkips(headings){
  const skips=[]; let prev=0;
  for(const h of headings){ if(prev&&h>prev+1)skips.push(`h${prev} -> h${h}`); prev=h; }
  return skips;
}

// Resolve internal hrefs against a set of site-relative file paths (posix style).
export function brokenInternalLinks(anchors,pagePath,fileSet){
  const broken=[];
  for(const href of anchors){
    if(/^(https?:)?\/\//i.test(href)||/^(mailto:|tel:|javascript:|data:|#)/i.test(href))continue;
    let clean=href.split('#')[0].split('?')[0]; if(!clean)continue;
    try{clean=decodeURIComponent(clean);}catch{}
    let rel;
    if(clean.startsWith('/'))rel=clean.slice(1);
    else{
      const dir=pagePath.includes('/')?pagePath.slice(0,pagePath.lastIndexOf('/')):'';
      const parts=(dir?dir.split('/'):[]).concat(clean.split('/'));
      const stack=[]; for(const part of parts){ if(part==='..')stack.pop(); else if(part&&part!=='.')stack.push(part); }
      rel=stack.join('/');
    }
    if(rel==='')rel='index.html';
    const candidates=[rel,rel.replace(/\/$/,'')+'/index.html',rel+'.html'];
    if(!candidates.some(c=>fileSet.has(c)))broken.push(href);
  }
  return [...new Set(broken)];
}

export const SEARCH_CRAWLERS=['*','googlebot','bingbot','yandexbot','baiduspider','duckduckbot'];
export const AI_CRAWLERS=['gptbot','oai-searchbot','chatgpt-user','perplexitybot','claudebot','ccbot','google-extended','bytespider','amazonbot'];
// Which major crawlers does robots.txt fully block (Disallow: /)?
export function blockedCrawlers(robotsTxt){
  if(!robotsTxt)return{search:[],ai:[]};
  const groups=[];let agents=[],rules=[];
  const flush=()=>{if(agents.length)groups.push({agents,rules});agents=[];rules=[];};
  for(const raw of robotsTxt.split(/\r?\n/)){
    const line=raw.split('#')[0].trim();if(!line)continue;
    const m=line.match(/^([a-z-]+)\s*:\s*(.*)$/i);if(!m)continue;
    const key=m[1].toLowerCase(),val=m[2].trim();
    if(key==='user-agent'){if(rules.length)flush();agents.push(val.toLowerCase());}
    else if(key==='disallow'||key==='allow')rules.push({key,val});
  }
  flush();
  const blocked=[];
  for(const g of groups){
    const fullBlock=g.rules.some(r=>r.key==='disallow'&&r.val==='/')&&!g.rules.some(r=>r.key==='allow'&&r.val==='/');
    if(fullBlock)blocked.push(...g.agents);
  }
  const uniq=[...new Set(blocked)];
  return{search:uniq.filter(a=>SEARCH_CRAWLERS.includes(a)),ai:uniq.filter(a=>AI_CRAWLERS.includes(a)),all:uniq};
}
export const validHreflang=l=>l==='x-default'||/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(l||'');

export function auditHtml(html,{robotsTxt=null,sitemap=null,llmsTxt=null,url=null,pagePath=null,fileSet=null}={}){
  const p=parseHtml(html); const checks=[];
  checks.push(C('title',8,!!p.title,p.title?`"${p.title}"`:'missing','Write a unique, descriptive title.'));
  checks.push(C('title-length',4,!!p.title&&p.title.length>=10&&p.title.length<=60,p.title?`${p.title.length} chars (aim 10-60)`:'missing','Keep the title between 10 and 60 characters so it is not cut off in search results.'));
  checks.push(C('meta-description',8,!!p.description,p.description?'present':'missing','Write a meta description that sells the click.'));
  checks.push(C('meta-description-length',4,!!p.description&&p.description.length>=50&&p.description.length<=160,p.description?`${p.description.length} chars (aim 50-160)`:'missing','Keep the meta description between 50 and 160 characters.'));
  checks.push(C('canonical',6,!!p.canonical,p.canonical||'missing','Add a canonical link to the preferred URL.'));
  if(p.canonical&&url){
    const match=normUrl(p.canonical)===normUrl(url);
    checks.push(C('canonical-match',4,match,match?'canonical matches this page URL':`canonical ${p.canonical} does not match page URL ${url}`,'Make the canonical point to this page itself, unless this page is a deliberate duplicate of another.'));
  }
  checks.push(C('viewport',4,!!p.viewport,p.viewport||'missing','Add a responsive viewport meta tag.'));
  checks.push(C('lang',3,!!p.lang,p.lang||'missing','Set <html lang="...">.'));
  checks.push(C('open-graph',7,!!(p.ogTitle&&p.ogDescription&&p.ogImage),[p.ogTitle&&'title',p.ogDescription&&'description',p.ogImage&&'image'].filter(Boolean).join(', ')||'missing','Add og:title, og:description and og:image.'));
  checks.push(C('twitter-card',2,!!p.twitterCard,p.twitterCard||'missing','Add twitter:card meta.'));
  checks.push(C('h1',7,p.h1.length===1,`${p.h1.length} h1`,'Use exactly one descriptive h1.'));
  const skips=headingSkips(p.headings);
  checks.push(C('heading-order',4,skips.length===0,skips.length?`skips: ${skips.join(', ')}`:(p.headings.length?p.headings.map(h=>'h'+h).join(' '):'no headings'),'Do not skip heading levels (for example h1 straight to h3); nest headings in order.'));
  checks.push(C('image-alt',6,p.imagesNoAlt===0,`${p.imagesNoAlt}/${p.images} images missing alt`,'Add meaningful alt text to every image.'));
  checks.push(C('image-dimensions',3,p.imagesNoDimensions===0,`${p.imagesNoDimensions}/${p.images} images missing width/height`,'Add width and height attributes to images to prevent layout shift.'));
  checks.push(C('schema',8,p.schemaValid,p.schemaValid?p.schemaTypes.join(', ')||'valid JSON-LD':(p.schemaCount?'invalid JSON-LD':'missing'),'Add valid Schema.org JSON-LD.'));
  checks.push(C('robots-txt',6,robotsTxt!=null,robotsTxt!=null?'present':'missing','Add robots.txt (allow crawling, point to sitemap).'));
  checks.push(C('sitemap',6,sitemap!=null,sitemap!=null?'present':'missing','Add sitemap.xml and reference it in robots.txt.'));
  checks.push(C('llms-txt',5,llmsTxt!=null,llmsTxt!=null?'present':'missing','Add llms.txt so AI search can understand the site.'));
  checks.push(C('favicon',2,p.favicon,p.favicon?'present':'missing','Add a favicon.'));
  checks.push(C('indexable',4,!/noindex/i.test(p.robotsMeta||''),p.robotsMeta||'indexable','Remove noindex if this page should rank.'));
  if(url)checks.push(C('https',4,url.startsWith('https://'),url,'Serve the site over HTTPS.'));
  const kb=p.htmlBytes/1024;
  checks.push(C('page-weight',3,kb<=100,`${kb.toFixed(1)} KB HTML (aim <= 100 KB; images/scripts not counted)`,'Trim inline HTML/CSS/JS, lazy-load below-the-fold content, and compress responses (gzip/brotli).'));
  checks.push(C('render-blocking',3,p.renderBlocking===0,`${p.renderBlocking} render-blocking script(s) in <head>`,'Add defer/async to head scripts, use type="module", or move them to the end of <body>.'));
  const badHreflang=p.hreflangs.filter(h=>!validHreflang(h.lang)||!h.href);
  checks.push(C('hreflang',3,badHreflang.length===0,
    p.hreflangs.length?`${p.hreflangs.map(h=>h.lang).join(', ')}${badHreflang.length?` (invalid: ${badHreflang.map(h=>h.lang).join(', ')})`:''}`:'none (fine for a single-language site; add for multilingual targeting)',
    'Use valid hreflang codes (en, en-us, bn, x-default) with absolute URLs, and make every version link back to the others.'));
  checks.push(C('favicon-sizes',2,p.faviconSizes,p.faviconSizes?'sizes/SVG/apple-touch-icon declared':'no favicon sizes declared','Add favicon sizes (e.g. 32x32, 180x180 apple-touch-icon) or an SVG favicon.'));
  checks.push(C('schema-types',3,p.schemaValid&&p.schemaTypes.length>0,
    p.schemaTypes.length?`types: ${p.schemaTypes.join(', ')}`:'no Schema.org types detected',
    'Add Schema.org JSON-LD with a specific @type for this page (Article, Product, LocalBusiness, FAQPage...).'));
  checks.push(C('word-count',5,p.wordCount>=300,`${p.wordCount} words (thin-content warning below 300)`,'Expand the page until it fully answers the search intent — depth beats keyword repetition.'));
  const origin=(()=>{try{return url?new URL(url).origin:null;}catch{return null;}})();
  let internal=0,external=0;
  for(const href of p.anchors){
    if(/^(mailto:|tel:|javascript:|data:|#)/i.test(href))continue;
    if(/^https?:\/\//i.test(href)||href.startsWith('//')){
      let same=false;try{same=!!origin&&new URL(href.startsWith('//')?'https:'+href:href).origin===origin;}catch{}
      if(same)internal++;else external++;
    }else internal++;
  }
  checks.push(C('internal-links',4,internal>=1,`${internal} internal / ${external} external links`,'Link to related pages on your own site with descriptive anchor text.'));
  checks.push(C('external-links',2,external>=1,`${external} external / ${internal} internal links`,'Cite credible external sources where you make claims.'));
  const blocked=blockedCrawlers(robotsTxt);
  checks.push(C('robots-crawlers',5,blocked.search.length===0,
    robotsTxt==null?'no robots.txt — nothing blocked':
    blocked.search.length?`BLOCKED search crawlers: ${blocked.search.join(', ')}${blocked.ai.length?`; AI crawlers blocked: ${blocked.ai.join(', ')}`:''}`:
    `no major search crawler blocked${blocked.ai.length?`; AI crawlers blocked by your choice: ${blocked.ai.join(', ')}`:''}`,
    'Remove Disallow: / for Googlebot/Bingbot/YandexBot/Baiduspider in robots.txt. Blocking AI crawlers (GPTBot, PerplexityBot, CCBot) is your choice — allow them if you want AI-answer visibility.'));
  let broken=[];
  if(fileSet&&pagePath!=null){
    broken=brokenInternalLinks(p.anchors,pagePath,fileSet);
    checks.push(C('broken-internal-links',6,broken.length===0,broken.length?broken.join(', '):'all internal links resolve','Fix or remove internal links that point to pages that do not exist.'));
  }
  const total=checks.reduce((a,c)=>a+c.weight,0), got=checks.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
  return {score:Math.round(got/total*100),parsed:p,checks,brokenLinks:broken,readiness:rankingReadiness(checks),engines:engineReadiness(checks),
    topFixes:checks.filter(c=>c.status==='fail').sort((a,b)=>b.weight-a.weight).slice(0,10).map(enrichFix)};
}

async function walk(dir,keep){
  const entries=await readdir(dir,{withFileTypes:true});
  const parts=await mapLimit(entries,16,async e=>{
    if(e.isDirectory()&&!e.name.startsWith('.')&&e.name!=='node_modules')return walk(join(dir,e.name),keep);
    return keep(e)?[join(dir,e.name)]:[];
  });
  return parts.flat();
}
export const listHtml=async dir=>(await walk(dir,e=>e.name.endsWith('.html'))).sort();
const listAllFiles=dir=>walk(dir,e=>e.isFile());
const posixRel=(dir,f)=>relative(dir,f).split(sep).join('/');

export const READINESS_GROUPS={
  Technical:['canonical','canonical-match','viewport','lang','robots-txt','robots-crawlers','sitemap','indexable','https','broken-internal-links','page-weight','render-blocking','hreflang','favicon','favicon-sizes'],
  Content:['title','title-length','meta-description','meta-description-length','h1','heading-order','image-alt','image-dimensions','word-count','internal-links','duplicate-titles','duplicate-descriptions'],
  Authority:['external-links','open-graph','twitter-card'],
  'AI-search':['llms-txt','schema','schema-types'],
};
export const ENGINE_GROUPS={
  Google:['indexable','robots-txt','robots-crawlers','sitemap','canonical','viewport','https','schema','page-weight','render-blocking'],
  'Bing family (Bing, Yahoo, DuckDuckGo, Ecosia)':['indexable','robots-txt','robots-crawlers','sitemap','canonical','title','meta-description'],
  Yandex:['indexable','robots-txt','robots-crawlers','sitemap','canonical','lang','hreflang'],
  Baidu:['indexable','robots-txt','robots-crawlers','sitemap','title','meta-description','lang','hreflang'],
  'AI answers (ChatGPT, Perplexity, Gemini, Copilot)':['llms-txt','schema','schema-types','heading-order','word-count','robots-crawlers'],
};
function groupScores(checks,groups){
  const out={};
  for(const [name,ids] of Object.entries(groups)){
    const rel=checks.filter(c=>ids.includes(c.id));
    const total=rel.reduce((a,c)=>a+c.weight,0),got=rel.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
    out[name]=total?Math.round(got/total*100):null;
  }
  return out;
}
export const rankingReadiness=checks=>groupScores(checks,READINESS_GROUPS);
export const engineReadiness=checks=>groupScores(checks,ENGINE_GROUPS);

// Multi-page audit of a site folder. Cap: first 100 HTML pages.
export async function auditSite(dir,{base=null,cap=100}={}){
  const root=resolve(dir);
  const grab=async n=>{try{return await readFile(join(root,n),'utf8');}catch{return null;}};
  const [robotsTxt,sitemap,llmsTxt]=await Promise.all([grab('robots.txt'),grab('sitemap.xml'),grab('llms.txt')]);
  const fileSet=new Set((await listAllFiles(root)).map(f=>posixRel(root,f)));
  const allPages=await listHtml(root);
  const files=allPages.slice(0,cap);
  const cleanBase=base?base.replace(/\/$/,''):null;
  const pages=await mapLimit(files,16,async file=>{
    const pagePath=posixRel(root,file);
    const html=await readFile(file,'utf8');
    const urlPath=pagePath==='index.html'?'':pagePath.replace(/index\.html$/,'');
    const url=cleanBase?`${cleanBase}/${urlPath}`:null;
    const r=auditHtml(html,{robotsTxt,sitemap,llmsTxt,url,pagePath,fileSet});
    return {path:pagePath,url,score:r.score,checks:r.checks,topFixes:r.topFixes,brokenLinks:r.brokenLinks,
      title:r.parsed.title,description:r.parsed.description};
  });
  const dupes=key=>{
    const map=new Map();
    for(const pg of pages){const v=(pg[key]||'').trim().toLowerCase();if(!v)continue;
      if(!map.has(v))map.set(v,[]);map.get(v).push(pg.path);}
    return [...map.entries()].filter(([,ps])=>ps.length>1).map(([value,ps])=>({value,pages:ps}));
  };
  const duplicateTitles=dupes('title'), duplicateDescriptions=dupes('description');
  const brokenLinks=pages.flatMap(pg=>pg.brokenLinks.map(href=>({page:pg.path,href})));
  const siteChecks=[
    C('duplicate-titles',5,duplicateTitles.length===0,
      duplicateTitles.length?duplicateTitles.map(d=>`"${d.value}" on ${d.pages.join(', ')}`).join('; '):'all titles unique',
      'Give every page a unique title.'),
    C('duplicate-descriptions',5,duplicateDescriptions.length===0,
      duplicateDescriptions.length?duplicateDescriptions.map(d=>`same description on ${d.pages.join(', ')}`).join('; '):'all descriptions unique',
      'Give every page a unique meta description.'),
    C('broken-internal-links',5,brokenLinks.length===0,
      brokenLinks.length?brokenLinks.map(b=>`${b.page} -> ${b.href}`).join('; '):'all internal links resolve',
      'Fix or remove internal links that point to pages that do not exist.'),
  ];
  const avg=pages.length?pages.reduce((a,p)=>a+p.score,0)/pages.length:0;
  const siteGot=siteChecks.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
  const siteTotal=siteChecks.reduce((a,c)=>a+c.weight,0);
  const score=Math.round(avg*0.85+(siteTotal?siteGot/siteTotal*100:100)*0.15);
  const fixCounts=new Map();
  for(const pg of pages)for(const f of pg.topFixes){
    const cur=fixCounts.get(f.id)||{...f,pages:0};cur.pages++;fixCounts.set(f.id,cur);}
  const siteFailIds=new Set(siteChecks.filter(c=>c.status==='fail').map(c=>c.id));
  const topFixes=[...siteChecks.filter(c=>c.status==='fail').map(c=>({...c,pages:pages.length})),
    ...[...fixCounts.values()].filter(f=>!siteFailIds.has(f.id)).sort((a,b)=>b.weight*b.pages-a.weight*a.pages)].slice(0,10).map(enrichFix);
  const allChecks=[...pages.flatMap(pg=>pg.checks),...siteChecks];
  return {site:true,score,pageCount:pages.length,totalPages:allPages.length,capped:allPages.length>cap,
    readiness:rankingReadiness(allChecks),engines:engineReadiness(allChecks),
    pages,siteChecks,duplicateTitles,duplicateDescriptions,brokenLinks,topFixes,
    checks:siteChecks};
}

const BN={title:'টাইটেল','title-length':'টাইটেলের দৈর্ঘ্য','meta-description':'মেটা ডেসক্রিপশন','meta-description-length':'মেটা ডেসক্রিপশনের দৈর্ঘ্য',canonical:'ক্যানোনিকাল লিংক','canonical-match':'ক্যানোনিকাল মিল',viewport:'মোবাইল ভিউপোর্ট',lang:'ভাষা (lang)','open-graph':'সোশ্যাল শেয়ার (Open Graph)','twitter-card':'Twitter কার্ড',h1:'প্রধান হেডিং (H1)','heading-order':'হেডিংয়ের ক্রম','image-alt':'ছবির alt টেক্সট','image-dimensions':'ছবির width/height',schema:'Schema ডেটা','robots-txt':'robots.txt',sitemap:'sitemap.xml','llms-txt':'llms.txt (AI সার্চ)',favicon:'ফেভিকন',indexable:'সার্চে দেখানো যাবে কিনা',https:'HTTPS','broken-internal-links':'ভাঙা ভেতরের লিংক','duplicate-titles':'একই টাইটেল বারবার','duplicate-descriptions':'একই ডেসক্রিপশন বারবার','page-weight':'পেজের ওজন','render-blocking':'রেন্ডার-ব্লকিং স্ক্রিপ্ট',hreflang:'hreflang ভাষা টার্গেটিং','favicon-sizes':'ফেভিকনের সাইজ','schema-types':'Schema টাইপ','word-count':'শব্দ সংখ্যা (পাতলা কনটেন্ট)','internal-links':'ভেতরের লিংক','external-links':'বাইরের লিংক','robots-crawlers':'robots.txt-এ ক্রলার ব্লক'};


function renderFixes(result){
  if(!result.topFixes.length)return 'Nothing to fix. 🎉';
  return result.topFixes.map((c,i)=>`${i+1}. **${c.id}**${c.pages&&c.pages>1?` (${c.pages} pages)`:''} — ${c.fix}\n   - Why it matters: ${c.why}\n   - Impact: **${c.impact}** · Effort: **${c.effort==='auto'?'auto (Ranklume can fix it)':'manual (needs your content)'}**`).join('\n');
}
function renderReadiness(result){
  if(!result.readiness)return '';
  const rows=Object.entries(result.readiness).map(([k,v])=>`| ${k} | ${v==null?'—':v+'/100'} |`).join('\n');
  const engines=result.engines?`\n### Per-engine readiness\n\n| Engine | Readiness |\n|---|---|\n${Object.entries(result.engines).map(([k,v])=>`| ${k} | ${v==null?'—':v+'/100'} |`).join('\n')}\n`:'';
  return `## Ranking readiness\n\n| Area | Score |\n|---|---|\n${rows}\n${engines}\n_On-page signals only: real authority comes from earned links, reviews and content quality — see docs/RANKING-PLAYBOOK.md. No score guarantees a top position on any engine._\n\n`;
}
function renderNextSteps(result){
  if(!result.topFixes.length)return '## Your next 3 steps\n1. Nothing urgent — re-run Ranklume after your next content change to keep it that way.\n';
  return `## Your next 3 steps\n${nextSteps(result).join('\n')}\n`;
}

export function renderReport(result,target,lang='en'){
  if(result.site){
    const pageRows=result.pages.map(p=>`| ${p.score} | \`${p.path}\` | ${p.topFixes.slice(0,3).map(f=>f.id).join(', ')||'—'} |`).join('\n');
    const siteRows=result.siteChecks.map(c=>`| ${c.status==='pass'?'✅':'❌'} | ${c.id} | ${c.detail} |`).join('\n');
    const fixes=renderFixes(result);
    const bnSection=lang==='bn'?`\n## আগে যা ঠিক করবেন\nস্কোর: **${result.score}/100**\n${result.topFixes.map((c,i)=>`${i+1}. **${BN[c.id]||c.id}** ঠিক করুন।`).join('\n')||'সব ঠিক আছে। 🎉'}\n`:'';
    return `# Ranklume SEO report\n\nTarget: \`${target}\`  \n**Site score: ${result.score}/100** across ${result.pageCount} page${result.pageCount===1?'':'s'}${result.capped?` (first ${result.pageCount} of ${result.totalPages})`:''}\n\n## Pages\n\n| Score | Page | Top issues |\n|---|---|---|\n${pageRows}\n\n## Site-wide checks\n\n| | Check | Detail |\n|---|---|---|\n${siteRows}\n\n## Top fixes\n${fixes}\n\n${renderReadiness(result)}${renderNextSteps(result)}${bnSection}\n_Generated by Ranklume. A score is a checklist result, not a ranking guarantee._\n`;
  }
  const rows=result.checks.map(c=>`| ${c.status==='pass'?'✅':'❌'} | ${c.id} | ${c.detail} |`).join('\n');
  const fixes=renderFixes(result);
  const bnSection=lang==='bn'?`\n## আগে যা ঠিক করবেন\nস্কোর: **${result.score}/100**\n${result.topFixes.map((c,i)=>`${i+1}. **${BN[c.id]||c.id}** ঠিক করুন।`).join('\n')||'সব ঠিক আছে। 🎉'}\n`:'';
  return `# Ranklume SEO report\n\nTarget: \`${target}\`  \n**Score: ${result.score}/100**\n\n| | Check | Detail |\n|---|---|---|\n${rows}\n\n## Top fixes\n${fixes}\n\n${renderReadiness(result)}${renderNextSteps(result)}${bnSection}\n_Generated by Ranklume. A score is a checklist result, not a ranking guarantee._\n`;
}

export function renderHtmlReport(result,target){
  const scoreColor=result.score>=80?'#16a34a':result.score>=50?'#d97706':'#dc2626';
  const checkRows=checks=>checks.map(c=>`<tr><td class="${c.status}">${c.status==='pass'?'✓':'✗'}</td><td><code>${escapeHtml(c.id)}</code></td><td>${escapeHtml(c.detail)}</td></tr>`).join('');
  const fixes=result.topFixes.map(c=>`<li><strong>${escapeHtml(c.id)}</strong>${c.pages&&c.pages>1?` <span class="muted">(${c.pages} pages)</span>`:''} — ${escapeHtml(c.fix)}<br><span class="muted">Why it matters: ${escapeHtml(c.why)}</span><br>Impact: <strong>${escapeHtml(c.impact)}</strong> · Effort: <strong>${c.effort==='auto'?'auto (Ranklume can fix it)':'manual (needs your content)'}</strong></li>`).join('')||'<li>Nothing to fix. 🎉</li>';
  const steps=result.topFixes.length?nextSteps(result).map(s=>`<li>${escapeHtml(s.replace(/^\d+\. /,'').replace(/\*\*/g,''))}</li>`).join(''):'<li>Nothing urgent — re-run Ranklume after your next content change.</li>';
  const body=result.site?`
    <h2>Pages (${result.pageCount}${result.capped?` of ${result.totalPages}`:''})</h2>
    <table><thead><tr><th>Score</th><th>Page</th><th>Top issues</th></tr></thead><tbody>
    ${result.pages.map(p=>`<tr><td><strong>${p.score}</strong></td><td><code>${escapeHtml(p.path)}</code></td><td>${escapeHtml(p.topFixes.slice(0,3).map(f=>f.id).join(', ')||'—')}</td></tr>`).join('')}
    </tbody></table>
    <h2>Site-wide checks</h2>
    <table><thead><tr><th></th><th>Check</th><th>Detail</th></tr></thead><tbody>${checkRows(result.siteChecks)}</tbody></table>`
  :`<h2>Checks</h2>
    <table><thead><tr><th></th><th>Check</th><th>Detail</th></tr></thead><tbody>${checkRows(result.checks)}</tbody></table>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ranklume SEO report — ${escapeHtml(target)}</title>
<style>
:root{color-scheme:light dark}
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;background:#f6f7fb;color:#111827}
@media(prefers-color-scheme:dark){body{background:#0b1020;color:#e5e7eb}.card{background:#151b31!important;border-color:#26304f!important}th,td{border-color:#26304f!important}.muted{color:#9ca3af!important}}
main{max-width:880px;margin:0 auto;padding:32px 20px 48px}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px}
.hero{display:flex;align-items:center;gap:24px;flex-wrap:wrap}
.score{width:112px;height:112px;border-radius:50%;display:grid;place-items:center;font-size:34px;font-weight:800;color:${scoreColor};border:8px solid ${scoreColor};flex:none}
.score small{display:block;font-size:13px;font-weight:600;text-align:center}
h1{margin:0 0 6px;font-size:26px}h2{margin:28px 0 12px;font-size:19px}
.muted{color:#6b7280}code{font-size:.92em}
table{width:100%;border-collapse:collapse;background:transparent}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid #e5e7eb;vertical-align:top}
td.pass{color:#16a34a;font-weight:700}td.fail{color:#dc2626;font-weight:700}
ol{line-height:1.65;padding-left:22px}
footer{color:#6b7280;font-size:14px}
</style></head><body><main>
<div class="card hero"><div class="score"><div>${result.score}<small>/ 100</small></div></div>
<div><h1>Ranklume SEO report</h1><p class="muted">Target: <code>${escapeHtml(target)}</code>${result.site?`<br>Site score across ${result.pageCount} page${result.pageCount===1?'':'s'}`:''}</p></div></div>
<div class="card">${body}
<h2>Ranking readiness</h2>
<table><thead><tr><th>Area</th><th>Score</th></tr></thead><tbody>${Object.entries(result.readiness||{}).map(([k,v])=>`<tr><td>${escapeHtml(k)}</td><td><strong>${v==null?'—':v+'/100'}</strong></td></tr>`).join('')}</tbody></table>
<h2>Per-engine readiness</h2>
<table><thead><tr><th>Engine</th><th>Readiness</th></tr></thead><tbody>${Object.entries(result.engines||{}).map(([k,v])=>`<tr><td>${escapeHtml(k)}</td><td><strong>${v==null?'—':v+'/100'}</strong></td></tr>`).join('')}</tbody></table>
<p class="muted">On-page signals only — no score guarantees a top position on any engine.</p>
<h2>Top fixes</h2><ol>${fixes}</ol><h2>Your next 3 steps</h2><ol>${steps}</ol></div>
<footer>Generated by Ranklume. A score is a checklist result, not a ranking guarantee.</footer>
</main></body></html>
`;
}

// Audit a live site through its sitemap.xml: pages fetched in parallel with a
// concurrency limit (default 8), robots/sitemap/llms fetched once and cached.
export async function auditRemoteSite(baseUrl,{cap=100,concurrency=8,fetchImpl=globalThis.fetch}={}){
  const origin=new URL(baseUrl).origin;
  const [robotsTxt,sitemap,llmsTxt]=await Promise.all([
    fetchTextCached(origin+'/robots.txt',{fetchImpl}),
    fetchTextCached(origin+'/sitemap.xml',{fetchImpl}),
    fetchTextCached(origin+'/llms.txt',{fetchImpl})]);
  let urls=parseSitemapUrls(sitemap).filter(u=>/^https?:\/\//.test(u));
  if(!urls.length)urls=[baseUrl];
  const totalPages=urls.length;
  urls=[...new Set(urls)].slice(0,cap);
  const fetched=await mapLimit(urls,concurrency,async url=>{
    const html=await fetchTextCached(url,{fetchImpl});
    return html==null?null:{url,html};
  });
  const pages=fetched.filter(Boolean).map(({url,html})=>{
    const r=auditHtml(html,{robotsTxt,sitemap,llmsTxt,url});
    let path;try{path=new URL(url).pathname;}catch{path=url;}
    return {path,url,score:r.score,checks:r.checks,topFixes:r.topFixes,brokenLinks:[],
      title:r.parsed.title,description:r.parsed.description};
  });
  if(!pages.length)throw new Error(`Could not fetch any page from ${baseUrl}`);
  const dupes=key=>{
    const map=new Map();
    for(const pg of pages){const v=(pg[key]||'').trim().toLowerCase();if(!v)continue;
      if(!map.has(v))map.set(v,[]);map.get(v).push(pg.path);}
    return [...map.entries()].filter(([,ps])=>ps.length>1).map(([value,ps])=>({value,pages:ps}));
  };
  const duplicateTitles=dupes('title'),duplicateDescriptions=dupes('description');
  const siteChecks=[
    C('duplicate-titles',5,duplicateTitles.length===0,
      duplicateTitles.length?duplicateTitles.map(d=>`"${d.value}" on ${d.pages.join(', ')}`).join('; '):'all titles unique',
      'Give every page a unique title.'),
    C('duplicate-descriptions',5,duplicateDescriptions.length===0,
      duplicateDescriptions.length?duplicateDescriptions.map(d=>`same description on ${d.pages.join(', ')}`).join('; '):'all descriptions unique',
      'Give every page a unique meta description.'),
  ];
  const avg=pages.reduce((a,p)=>a+p.score,0)/pages.length;
  const siteGot=siteChecks.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
  const siteTotal=siteChecks.reduce((a,c)=>a+c.weight,0);
  const score=Math.round(avg*0.85+(siteTotal?siteGot/siteTotal*100:100)*0.15);
  const fixCounts=new Map();
  for(const pg of pages)for(const f of pg.topFixes){
    const cur=fixCounts.get(f.id)||{...f,pages:0};cur.pages++;fixCounts.set(f.id,cur);}
  const siteFailIds=new Set(siteChecks.filter(c=>c.status==='fail').map(c=>c.id));
  const topFixes=[...siteChecks.filter(c=>c.status==='fail').map(c=>({...c,pages:pages.length})),
    ...[...fixCounts.values()].filter(f=>!siteFailIds.has(f.id)).sort((a,b)=>b.weight*b.pages-a.weight*a.pages)].slice(0,10).map(enrichFix);
  const allChecks=[...pages.flatMap(pg=>pg.checks),...siteChecks];
  return {site:true,remote:true,score,pageCount:pages.length,totalPages,capped:totalPages>cap,
    readiness:rankingReadiness(allChecks),engines:engineReadiness(allChecks),
    pages,siteChecks,duplicateTitles,duplicateDescriptions,brokenLinks:[],topFixes,checks:siteChecks};
}

export async function loadTarget(target){
  if(/^https?:\/\//.test(target)){
    const res=await fetch(target,{redirect:'follow'}); if(!res.ok)throw new Error(`HTTP ${res.status} for ${target}`);
    const html=await res.text(); const origin=new URL(target).origin;
    const [robotsTxt,sitemap,llmsTxt]=await Promise.all([
      fetchTextCached(origin+'/robots.txt'),fetchTextCached(origin+'/sitemap.xml'),fetchTextCached(origin+'/llms.txt')]);
    return {html,url:target,isDir:false,robotsTxt,sitemap,llmsTxt};
  }
  const st=await stat(target); const dir=st.isDirectory()?target:dirname(target);
  const file=st.isDirectory()?join(target,'index.html'):target;
  const html=await readFile(file,'utf8');
  const grab=async n=>{try{return await readFile(join(dir,n),'utf8');}catch{return null;}};
  const [robotsTxt,sitemap,llmsTxt]=await Promise.all([grab('robots.txt'),grab('sitemap.xml'),grab('llms.txt')]);
  return {html,dir,file,isDir:st.isDirectory(),robotsTxt,sitemap,llmsTxt};
}
export {basename};
