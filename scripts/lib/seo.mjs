// Mendserp core — original, zero-dependency SEO checks.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, dirname, basename, relative, resolve, sep } from 'node:path';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { applyConfigToChecks, isIgnored, scoreOf, scoredChecks } from './config.mjs';
import { localizedSummary } from './i18n.mjs';
import { enrichIssueGuide } from './guide.mjs';

export const MENDSERP_VERSION='2.3.0';
export const DEFAULT_USER_AGENT=`Mendserp/${MENDSERP_VERSION} (+https://github.com/xenzite/mendserp)`;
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

// ---- SSRF guard + safe fetch (v0.9) -------------------------------------
// Auditing a URL must never become a way to probe the machine Mendserp runs
// on. Every request — the first URL and every redirect hop — is checked:
// http/https only, no embedded credentials, no localhost / private /
// loopback / link-local / multicast / reserved / cloud-metadata addresses,
// including hostnames that resolve to them. Responses are time- and
// size-capped, redirects are followed manually so each hop is re-checked,
// and redirect loops are detected instead of chased forever.
// Honest limit: DNS is validated immediately before each request, but the
// platform fetch resolves again when connecting, so a hostile DNS server
// flipping answers between the two lookups (rebinding/TOCTOU) cannot be
// fully pinned with zero dependencies without breaking TLS. The guard stops
// direct, redirect-based and normally-resolving private targets.
// `--allow-private` (allowPrivate) exists only for auditing your OWN local
// dev server; never enable it for a URL someone else gave you.
const METADATA_HOSTS=new Set(['metadata.google.internal','metadata','instance-data','instance-data-compute']);
export function isPrivateIp(ip){
  if(!ip)return true;
  let s=String(ip).trim().toLowerCase().replace(/^\[|\]$/g,'').split('%')[0];
  if(s.startsWith('::ffff:'))s=s.slice(7); // IPv4-mapped IPv6
  if(isIP(s)===4){
    const [a,b]=s.split('.').map(Number);
    return a===0||a===10||a===127||(a===169&&b===254)||(a===172&&b>=16&&b<=31)
      ||(a===192&&b===168)||(a===192&&b===0)||(a===198&&(b===18||b===19))
      ||(a===198&&b===51)||(a===203&&b===0)||a>=224;
  }
  if(isIP(s)===6){
    if(s==='::1'||s==='::')return true;
    const head=s.split(':')[0];
    const first=head?parseInt(head,16):0;
    return (first&0xffc0)===0xfe80        // fe80::/10 link-local
      ||(first&0xfe00)===0xfc00           // fc00::/7 unique-local
      ||(first&0xff00)===0xff00           // ff00::/8 multicast
      ||s.startsWith('2001:db8:')||s==='2001:db8::'; // documentation
  }
  return true; // unparseable = not provably public
}
export class SsrfBlockedError extends Error{
  constructor(url,reason){super(`Blocked by SSRF guard: ${url} — ${reason}`);this.name='SsrfBlockedError';this.url=url;this.reason=reason;this.blocked=true;}
}
export async function assertPublicUrl(rawUrl,{allowPrivate=false,lookupImpl=null,fetchImpl=null}={}){
  let u;try{u=new URL(rawUrl);}catch{throw new SsrfBlockedError(String(rawUrl),'not a valid URL');}
  if(!/^https?:$/.test(u.protocol))throw new SsrfBlockedError(u.href,`scheme ${u.protocol} is not http/https`);
  if(u.username||u.password)throw new SsrfBlockedError(u.href,'URLs with embedded credentials are refused');
  if(allowPrivate)return u;
  const host=u.hostname.toLowerCase().replace(/\.$/,'');
  if(host==='localhost'||host.endsWith('.localhost')||METADATA_HOSTS.has(host))
    throw new SsrfBlockedError(u.href,`host ${host} is local/metadata`);
  if(isIP(host)){
    if(isPrivateIp(host))throw new SsrfBlockedError(u.href,`${host} is a private/reserved address`);
    return u;
  }
  // Hostname: every resolved address must be public. When a caller injects
  // its own fetchImpl (tests, trusted embedding code) without a lookupImpl,
  // DNS is skipped — that caller owns the transport. The CLI always uses
  // the platform fetch, so real audits always resolve and check.
  const lookup=lookupImpl||((!fetchImpl||fetchImpl===globalThis.fetch)
    ?(h=>dnsLookup(h,{all:true,verbatim:true})):null);
  if(lookup){
    let addrs;
    try{addrs=await lookup(host);}catch(e){throw new SsrfBlockedError(u.href,`DNS lookup failed for ${host} (${e.code||e.message})`);}
    const list=(Array.isArray(addrs)?addrs:[addrs]).map(a=>typeof a==='string'?a:a.address).filter(Boolean);
    if(!list.length)throw new SsrfBlockedError(u.href,`DNS returned no addresses for ${host}`);
    const bad=list.find(ip=>isPrivateIp(ip));
    if(bad)throw new SsrfBlockedError(u.href,`${host} resolves to private/reserved address ${bad}`);
  }
  return u;
}
// Per-host rate limiter: request *starts* to one host are spaced by delayMs.
export function makeRateLimiter(delayMs=0){
  let chain=Promise.resolve(),last=0;
  return ()=>{
    if(!delayMs)return Promise.resolve();
    const run=chain.then(async()=>{
      const wait=last+delayMs-Date.now();
      if(wait>0)await new Promise(r=>setTimeout(r,wait));
      last=Date.now();
    });
    chain=run.catch(()=>{});return run;
  };
}
const headerOf=(res,name)=>{
  try{return res.headers?.get?.(name)??null;}catch{return null;}
};
// Fetch with the SSRF guard on every hop. Never throws for HTTP/network
// problems — returns {ok:false,error|blocked,...} with the redirect chain
// as evidence. Body is capped at maxBytes (truncated:true when cut).
export async function safeFetch(rawUrl,{fetchImpl=globalThis.fetch,lookupImpl=null,allowPrivate=false,
  timeoutMs=10000,maxBytes=2*1024*1024,maxRedirects=10,rateLimit=null,userAgent=DEFAULT_USER_AGENT}={}){
  const started=Date.now();const chain=[];const seen=new Set();
  let current=String(rawUrl);
  for(let hop=0;hop<=maxRedirects;hop++){
    let u;
    try{u=await assertPublicUrl(current,{allowPrivate,lookupImpl,fetchImpl});}
    catch(e){return {ok:false,blocked:true,url:String(rawUrl),finalUrl:current,status:null,error:e.message,
      reason:e.reason||e.message,redirectChain:chain,loop:false,headers:{},body:'',bytes:0,truncated:false,
      durationMs:Date.now()-started};}
    const key=u.href;
    if(seen.has(key))return {ok:false,url:String(rawUrl),finalUrl:current,status:null,error:`Redirect loop at ${current}`,
      redirectChain:chain,loop:true,headers:{},body:'',bytes:0,truncated:false,durationMs:Date.now()-started};
    seen.add(key);
    if(rateLimit)await rateLimit();
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
    let res;
    try{
      res=await fetchImpl(u.href,{redirect:'manual',signal:ctrl.signal,
        headers:{'user-agent':userAgent,'accept':'text/html,application/xhtml+xml,application/xml,text/plain,*/*;q=0.5',
          'accept-encoding':'gzip, deflate, br'}});
    }catch(e){
      clearTimeout(timer);
      const timedOut=e.name==='AbortError';
      return {ok:false,url:String(rawUrl),finalUrl:u.href,status:null,
        error:timedOut?`Timed out after ${timeoutMs} ms`:`Fetch failed: ${e.message}`,
        timedOut,redirectChain:chain,loop:false,headers:{},body:'',bytes:0,truncated:false,
        durationMs:Date.now()-started};
    }
    clearTimeout(timer);
    const status=res.status??(res.ok?200:0);
    const location=headerOf(res,'location');
    if(status>=300&&status<400&&location){
      let next;try{next=new URL(location,u.href).href;}catch{next=location;}
      chain.push({url:u.href,status,location:next});
      try{await res.body?.cancel?.();}catch{}
      if(hop===maxRedirects)return {ok:false,url:String(rawUrl),finalUrl:next,status,
        error:`Too many redirects (>${maxRedirects})`,redirectChain:chain,loop:false,headers:{},
        body:'',bytes:0,truncated:false,durationMs:Date.now()-started};
      current=next;continue;
    }
    // Read the body with a hard size cap.
    let body='',bytes=0,truncated=false;
    try{
      if(res.body&&typeof res.body.getReader==='function'){
        const reader=res.body.getReader();const chunks=[];let total=0;
        for(;;){
          const {done,value}=await reader.read();if(done)break;
          total+=value.byteLength;
          if(total>maxBytes){truncated=true;const keep=value.slice(0,value.byteLength-(total-maxBytes));
            if(keep.byteLength)chunks.push(keep);try{await reader.cancel();}catch{}break;}
          chunks.push(value);
        }
        const buf=Buffer.concat(chunks.map(c=>Buffer.from(c)));
        bytes=buf.byteLength;body=buf.toString('utf8');
      }else{
        body=await res.text();bytes=Buffer.byteLength(body);
        if(bytes>maxBytes){body=Buffer.from(body).slice(0,maxBytes).toString('utf8');bytes=maxBytes;truncated=true;}
      }
    }catch(e){body='';}
    const headers={};
    for(const name of ['content-type','content-encoding','content-length','x-robots-tag','cache-control','last-modified','etag','server','strict-transport-security','content-security-policy','x-content-type-options','x-frame-options','referrer-policy','permissions-policy','cross-origin-opener-policy','cross-origin-resource-policy','x-powered-by','set-cookie'])
      {const v=headerOf(res,name);if(v!=null)headers[name]=v;}
    return {ok:status>=200&&status<300,url:String(rawUrl),finalUrl:u.href,status,headers,body,bytes,
      truncated,redirectChain:chain,loop:false,durationMs:Date.now()-started,
      contentType:headers['content-type']||null,contentEncoding:headers['content-encoding']||null,
      xRobotsTag:headers['x-robots-tag']||null};
  }
}

// In-memory cache for text fetches (robots.txt / sitemap.xml / llms.txt / pages),
// so repeat audits in one process never re-download the same URL. All fetches
// go through safeFetch, so cached aux files get the SSRF guard too.
const fetchCache=new Map();
export function clearFetchCache(){fetchCache.clear();}
export function fetchTextCached(url,{fetchImpl=globalThis.fetch,lookupImpl=null,allowPrivate=false}={}){
  const key=`${allowPrivate?'priv:':''}${url}`;
  if(!fetchCache.has(key)){
    fetchCache.set(key,(async()=>{
      const r=await safeFetch(url,{fetchImpl,lookupImpl,allowPrivate});
      return r.ok?r.body:null;
    })());
  }
  return fetchCache.get(key);
}
export const parseSitemapUrls=xml=>xml?[...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m=>decode(m[1])):[];

export function parseHtml(html){
  const get=(re)=>{const m=html.match(re);return m?decode(m[1].replace(/<[^>]+>/g,'')):null;};
  const metas=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]);
  const metaBy=(key,val)=>{for(const t of metas){if((attr(t,key)||'').toLowerCase()===val)return attr(t,'content');}return null;};
  const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]);
  // Markup inside <script> strings is not served content — do not count it
  // as headings, links or images a raw-HTML crawler would see.
  const visibleHtml=html.replace(/<script[\s\S]*?<\/script>/gi,'');
  const imgs=[...visibleHtml.matchAll(/<img\b[^>]*>/gi)].map(m=>m[0]);
  const anchors=[...visibleHtml.matchAll(/<a\b[^>]*>/gi)].map(m=>attr(m[0],'href')).filter(Boolean);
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
  const scriptSrcs=[...html.matchAll(/<script\b[^>]*>/gi)].map(m=>attr(m[0],'src')).filter(Boolean);
  const framework=/_next\/static|__NEXT_DATA__/i.test(html)?'Next.js'
    :/_nuxt\/|__NUXT__/i.test(html)?'Nuxt'
    :/astro-island|_astro\//i.test(html)?'Astro'
    :/ng-version|<app-root/i.test(html)?'Angular'
    :/\/assets\/[^"']+-[\w-]{6,}\.(?:js|mjs)/i.test(html)?'Vite SPA'
    :null;
  const rootMatch=html.match(/<(?:div|main)\b[^>]*\bid\s*=\s*["'](root|app|__next|__nuxt)["'][^>]*>\s*<\/(?:div|main)>/i)
    ||html.match(/<app-root\b[^>]*>\s*<\/app-root>/i);
  const emptyRoot=rootMatch?(rootMatch[1]||'app-root'):null;
  // Phase C (v2.3.0) raw evidence for the 22 new checks.
  const anchorTags=[...visibleHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m=>({href:attr('<a'+m[1]+'>','href'),target:attr('<a'+m[1]+'>','target'),rel:attr('<a'+m[1]+'>','rel')||'',text:decode(m[2].replace(/<[^>]+>/g,' ')),aria:attr('<a'+m[1]+'>','aria-label')}));
  const ids=[...visibleHtml.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1]);
  const dupIds=[...new Set(ids.filter((v,i)=>ids.indexOf(v)!==i))];
  const headingTexts=[...visibleHtml.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map(m=>decode(m[1].replace(/<[^>]+>/g,'')));
  const iframeTags=[...visibleHtml.matchAll(/<iframe\b[^>]*>/gi)].map(m=>m[0]);
  const buttonTags=[...visibleHtml.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].map(m=>({text:decode(m[2].replace(/<[^>]+>/g,' ')),aria:attr('<button'+m[1]+'>','aria-label')||attr('<button'+m[1]+'>','title')}));
  const imgTags=imgs;
  const externalOrigins=new Set();
  for(const t of [...links.filter(t=>/stylesheet|preload|font/i.test(attr(t,'rel')||'')),...html.matchAll(/<script\b[^>]*>/gi).map(m=>m[0]),...imgs]){
    const u=attr(t,'href')||attr(t,'src'); if(u&&/^https?:\/\//i.test(u)){try{externalOrigins.add(new URL(u).origin);}catch{}}
  }
  const preconnectOrigins=new Set(links.filter(t=>(attr(t,'rel')||'').toLowerCase().includes('preconnect')).map(t=>{try{return new URL(attr(t,'href')).origin;}catch{return null;}}).filter(Boolean));
  const phaseC={
    charset:(metas.map(t=>attr(t,'charset')).find(Boolean)||(/http-equiv\s*=\s*["']content-type["'][^>]*charset=([\w-]+)/i.exec(html)||[])[1]||null),
    themeColor:metaBy('name','theme-color'),
    manifest:links.some(t=>(attr(t,'rel')||'').toLowerCase().split(/\s+/).includes('manifest')),
    twitterImage:metaBy('name','twitter:image')||metaBy('property','twitter:image'),
    emptyHeadings:headingTexts.filter(t=>!t).length,
    noopenerBad:anchorTags.filter(a=>(a.target||'').toLowerCase()==='_blank'&&!/noopener|noreferrer/i.test(a.rel)).length,
    blankLinks:anchorTags.filter(a=>(a.target||'').toLowerCase()==='_blank').length,
    weakAnchors:anchorTags.filter(a=>/^(click here|here|read more|more|link|this|go)$/i.test((a.text||'').trim())).length,
    emptyLinks:anchorTags.filter(a=>a.href&&!a.text&&!a.aria).length,
    dupIds,
    iframesNoTitle:iframeTags.filter(t=>!attr(t,'title')).length, iframes:iframeTags.length,
    buttonsNoName:buttonTags.filter(b=>!b.text&&!b.aria).length, buttons:buttonTags.length,
    skipLink:anchorTags.some(a=>/^#/.test(a.href||'')&&/skip/i.test(a.text||'')),
    imagesLazy:imgTags.filter(t=>/lazy/i.test(attr(t,'loading')||'')).length,
    imagesSrcset:imgTags.filter(t=>attr(t,'srcset')).length,
    imagesModern:imgTags.filter(t=>/\.(webp|avif)(\?|$)/i.test(attr(t,'src')||'')||/image\/(webp|avif)/i.test(attr(t,'type')||'')).length,
    externalOrigins:[...externalOrigins], preconnectOrigins:[...preconnectOrigins],
    fontLinks:links.map(t=>attr(t,'href')||'').filter(h=>/fonts\.googleapis\.com\/css/i.test(h)),
    metaRefresh:metas.some(t=>/refresh/i.test(attr(t,'http-equiv')||'')),
    inlineHandlers:(visibleHtml.match(/\son(click|load|error|mouseover|submit|change|focus|blur)\s*=/gi)||[]).length,
    hashOnlyLinks:anchorTags.filter(a=>a.href==='#'||a.href==='#!').length,
  };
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
    h1:[...visibleHtml.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>decode(m[1].replace(/<[^>]+>/g,''))),
    headings:[...visibleHtml.matchAll(/<h([1-6])\b/gi)].map(m=>+m[1]),
    images:imgs.length,
    imagesNoAlt:imgs.filter(t=>!attr(t,'alt')).length,
    imagesNoDimensions:imgs.filter(t=>!attr(t,'width')||!attr(t,'height')).length,
    anchors,
    schemaCount:schemas.length, schemaValid, schemaTypes,
    htmlBytes:Buffer.byteLength(html),
    renderBlocking, hreflangs, faviconSizes, wordCount, scriptSrcs, framework, emptyRoot,
    textLength:bodyText.length, phaseC,
  };
}


// JS-rendering shell detection: the served HTML is nearly empty and the real
// content only appears after JavaScript runs. Conservative on purpose — a
// server-rendered page (even from Next/Nuxt/Astro) has real words and passes.
export function detectJsShell(p){
  const shell=p.wordCount<50&&p.scriptSrcs.length>=1&&!!(p.emptyRoot||p.framework);
  return {shell,framework:p.framework||(p.emptyRoot?'React/Vue SPA':null),
    evidence:shell?`served HTML has only ${p.wordCount} words, an empty ${p.emptyRoot?'#'+p.emptyRoot:'app'} shell and ${p.scriptSrcs.length} script(s)${p.scriptSrcs[0]?` (e.g. ${p.scriptSrcs[0]})`:''} — content appears to render only with JavaScript`
      :`served HTML contains ${p.wordCount} words of real content`};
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
  'llms-txt':{why:'llms.txt is a proposed convention some AI tools read; Google has said it does not use it, so it carries low weight here — cheap to add, never a substitute for crawlable content.',impact:'low',effort:'auto'},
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
  'js-rendering':{why:'Mendserp reads the served HTML, and so do many crawlers and AI assistants. If your content only appears after JavaScript runs, they may see an empty page even though visitors see a full one.',impact:'high',effort:'manual'},
  'hreflang-reciprocal':{why:'Google only honours hreflang sets that link back to each other (reciprocal) and include an x-default fallback; one-way annotations are ignored.',impact:'medium',effort:'manual'},
  'robots-crawlers':{why:'If robots.txt blocks Googlebot, Bingbot, YandexBot or Baiduspider, that engine cannot index you at all — no ranking is possible there.',impact:'high',effort:'manual'},
  'crawl-status':{why:'Pages that return 4xx/5xx (or time out) cannot be indexed, and internal links to them waste crawl budget and frustrate visitors.',impact:'high',effort:'manual'},
  'crawl-redirects':{why:'Redirect chains and loops slow crawlers and visitors, can drop ranking signals, and loops make a page unreachable.',impact:'high',effort:'manual'},
  'crawl-indexability':{why:'A page listed in your sitemap or linked internally but blocked by robots.txt, meta noindex or X-Robots-Tag sends contradictory signals — engines may drop it entirely.',impact:'high',effort:'manual'},
  'crawl-canonical-chain':{why:'Canonicals pointing at other canonicals, redirects, errors or noindex pages are often ignored, so duplicate versions compete instead of consolidating.',impact:'high',effort:'manual'},
  'crawl-orphans':{why:'Orphan pages (in the sitemap but linked from nowhere) get little authority and are crawled rarely; deep pages (4+ clicks) are found late.',impact:'medium',effort:'manual'},
  'crawl-compression':{why:'Uncompressed HTML wastes bandwidth and slows first paint, especially on mobile networks; gzip/brotli usually cuts HTML by 70-85%.',impact:'medium',effort:'manual'},
  'sitemap-deep':{why:'A sitemap listing redirects, errors, noindex, blocked, duplicate or cross-host URLs teaches crawlers to distrust it and wastes crawl budget.',impact:'high',effort:'manual'},
  'robots-deep':{why:'Malformed robots.txt rules, relative Sitemap lines or accidental blocks silently stop crawlers reaching pages you want indexed.',impact:'high',effort:'manual'},
  'schema-deep':{why:'Structured data missing the fields a rich result requires (or using deprecated types) is ignored — the page loses its chance at enhanced search and AI-answer presentation.',impact:'medium',effort:'manual'},
  'meta-charset':{why:'Without an early charset declaration browsers may guess the encoding and mangle Bangla or other non-English text.',impact:'medium',effort:'auto'},
  'theme-color':{why:'theme-color tints the mobile browser chrome with your brand colour, making the site feel like a finished product.',impact:'low',effort:'auto'},
  'web-manifest':{why:'A web app manifest lets visitors install your site to the home screen with your name and icons.',impact:'low',effort:'manual'},
  'og-image-absolute':{why:'Social crawlers ignore relative og:image URLs, so shares show no picture.',impact:'medium',effort:'manual'},
  'twitter-image':{why:'Without twitter:image, X/Twitter shares fall back or show no picture.',impact:'low',effort:'auto'},
  'canonical-absolute':{why:'Relative canonicals are error-prone across mirrors and staging hosts; absolute canonicals are unambiguous.',impact:'medium',effort:'manual'},
  'empty-headings':{why:'Empty headings break the document outline for screen readers and AI parsers.',impact:'medium',effort:'manual'},
  'noopener-links':{why:'target=_blank without rel=noopener lets the opened page script-control your tab (tabnabbing) and costs performance.',impact:'medium',effort:'manual'},
  'descriptive-anchors':{why:'"Click here" anchors tell search engines and screen-reader users nothing about the destination.',impact:'medium',effort:'manual'},
  'empty-links':{why:'Links with no text or label are invisible to screen readers and waste internal-link value.',impact:'medium',effort:'manual'},
  'duplicate-ids':{why:'Duplicate id attributes break anchors, labels and scripts that target the first match only.',impact:'medium',effort:'manual'},
  'iframe-title':{why:'Iframes without a title are announced as unnamed frames to screen-reader users.',impact:'medium',effort:'manual'},
  'button-name':{why:'Icon-only buttons without an accessible name cannot be understood or voice-controlled.',impact:'medium',effort:'manual'},
  'skip-link':{why:'A skip link lets keyboard users jump past repeated navigation straight to content.',impact:'low',effort:'manual'},
  'image-lazy-loading':{why:'Lazy-loading below-the-fold images saves mobile data and speeds first paint.',impact:'medium',effort:'manual'},
  'image-srcset':{why:'srcset lets phones download small images instead of desktop-sized files.',impact:'medium',effort:'manual'},
  'modern-image-format':{why:'WebP/AVIF images are typically 25-50% smaller than JPEG/PNG at the same quality.',impact:'medium',effort:'manual'},
  'preconnect-hints':{why:'Preconnect warms up connections to font/CDN origins so assets start downloading sooner.',impact:'low',effort:'manual'},
  'font-display':{why:'Google Fonts without display=swap can hide text while fonts load (FOIT), hurting LCP and CLS.',impact:'medium',effort:'manual'},
  'meta-refresh':{why:'Meta refresh redirects are slow, break the back button and pass weaker signals than a real 301.',impact:'medium',effort:'manual'},
  'inline-event-handlers':{why:'Inline onclick-style handlers block a strict Content-Security-Policy and mix behaviour into markup.',impact:'low',effort:'manual'},
  'hash-only-links':{why:'href="#" links jump to the top, pollute history and usually mean a button was faked with a link.',impact:'low',effort:'manual'},
};
export const enrichFix=c=>({...c,...(FIX_HELP[c.id]||{why:'Fixing this helps search engines and AI assistants understand your page.',impact:'medium',effort:'manual'})});
export const nextSteps=result=>result.topFixes.slice(0,3).map((c,i)=>
  `${i+1}. ${c.effort==='auto'?'Let Mendserp fix':'Fix'} **${c.id}**${c.pages&&c.pages>1?` (${c.pages} pages)`:''} — ${c.fix}`);

// ---- Problem -> Solution -------------------------------------------------
// Every failed check carries: problem (what is wrong, with your own values),
// solution (exact copy-paste snippet built from your title/description/URL),
// steps (numbered, beginner plain English: where to paste, what to change),
// verify (how to prove it worked) and, for auto-fixable checks, the exact
// Mendserp fix command. Placeholders in [brackets] are the only parts you
// must replace with your own real content — Mendserp never invents it.
const escAttr=s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const trimTo=(s,max)=>{if(!s||s.length<=max)return s||'';const cut=s.slice(0,max-1);return cut.slice(0,cut.lastIndexOf(' ')>0?cut.lastIndexOf(' '):max-1).trim()+'…';};
const originOf=u=>{try{return u?new URL(u).origin:null;}catch{return null;}};
export function fixCommand(ctx={}){
  const base=(ctx.base||originOf(ctx.url)||'https://example.com').replace(/\/$/,'');
  const dir=ctx.fixTarget||(ctx.target&&!/^https?:\/\//.test(ctx.target)?ctx.target:'./your-site-folder');
  return `node scripts/fix.mjs ${dir} --base ${base}          # dry-run: shows the plan, writes nothing\nnode scripts/fix.mjs ${dir} --base ${base} --write  # apply after you approve the plan`;
}
export function auditCommand(ctx={}){
  const base=ctx.base?` --base ${ctx.base.replace(/\/$/,'')}`:'';
  return `node scripts/audit.mjs ${ctx.target||ctx.url||'<your-site-folder-or-url>'}${base}`;
}
const HEAD_STEPS=['Open the page file (usually `index.html` or your template/layout file).',
  'Find the closing `</head>` tag and paste the code just above it.',
  'Replace anything in [brackets] with your own real text or URL, then save and deploy.'];
const FILE_STEPS=name=>[`Create a new file named \`${name}\` in your site root (the same folder as your home page, so it is served at \`/${name}\`).`,
  'Paste the content above into it exactly as shown.',
  'Replace anything in [brackets], save, and deploy.'];
const BODY_STEPS=['Open the page file (usually `index.html` or your template/layout file).',
  'Paste or edit the code inside `<body>...</body>` where the content belongs.',
  'Replace anything in [brackets] with your own real content, then save and deploy.'];

export function solutionFor(check,ctx={}){
  const p=ctx.p||{};
  const base=(ctx.base||originOf(ctx.url)||'https://example.com').replace(/\/$/,'');
  const pageUrl=ctx.url||base+'/';
  const title=p.title||'[Your Page Title]';
  const desc=p.description||'[One or two sentences that sell the click: what this page offers and why it is worth visiting.]';
  const verifyAudit=`Re-run the audit and check that \`${check.id}\` now passes:\n${auditCommand(ctx)}`;
  const S=(solution,solutionLang,steps,verify=verifyAudit)=>({solution,solutionLang,steps,verify});
  switch(check.id){
    case 'title': return S(`<title>${escAttr(p.h1?.[0]||title)}</title>`,'html',HEAD_STEPS,
      `Open the page, view source (Ctrl+U) and confirm the <title> is there. Then: ${verifyAudit}`);
    case 'title-length': {
      const now=p.title||''; const suggestion=now.length>60?trimTo(now,60):`${now} — [add your main keyword or benefit]`;
      return S(`<!-- Now (${now.length} chars): ${now} -->\n<title>${escAttr(suggestion)}</title>`,'html',
        ['Your title must be 10-60 characters so search engines do not cut it off.',
         ...HEAD_STEPS.slice(0,1),'Replace the existing <title>...</title> line with the one above (edit the words, keep your main keyword near the front).','Save and deploy.'],
        `Count the characters (aim 10-60), then: ${verifyAudit}`);
    }
    case 'meta-description': return S(`<meta name="description" content="${escAttr(desc)}">`,'html',
      ['Write 1-2 sentences (50-160 characters) that sell the click — Mendserp will not invent this for you.',...HEAD_STEPS]);
    case 'meta-description-length': {
      const now=p.description||'';
      const suggestion=now.length>160?trimTo(now,160):`${now} [Add one short benefit or call to action.]`;
      return S(`<!-- Now (${now.length} chars): ${now} -->\n<meta name="description" content="${escAttr(suggestion)}">`,'html',
        ['Your meta description must be 50-160 characters; longer text gets cut off in search results.',
         'Open the page file and replace the existing <meta name="description" ...> line with the one above.',
         'Edit the words so it still reads naturally, save, and deploy.'],
        `Count the characters (aim 50-160), then: ${verifyAudit}`);
    }
    case 'canonical': return S(`<link rel="canonical" href="${escAttr(pageUrl)}">`,'html',HEAD_STEPS);
    case 'canonical-match': return S(`<!-- WRONG now: <link rel="canonical" href="${escAttr(p.canonical||'[current canonical]')}"> -->\n<!-- CORRECT for THIS page: -->\n<link rel="canonical" href="${escAttr(pageUrl)}">\n<!-- Pattern for every affected page: canonical = that page's OWN final URL. -->\n<!-- Next.js route metadata example: export const metadata = { alternates: { canonical: '${escAttr((()=>{try{return new URL(pageUrl).pathname}catch{return '/[this-page-path]'}})())}' } }; -->`,'html',
      ['List every affected page from the report; do not copy one page canonical to all pages.',
       'Find where canonical is generated: static HTML <head>, layout/template, CMS SEO field, or framework metadata. A root layout canonical inherited by every route is the usual cause.',
       'Change the generator so each route/page outputs its own final absolute URL (Next.js: metadata.alternates.canonical per route; WordPress/Shopify: the SEO canonical field/template for that page; static HTML: edit each file).',
       'Keep a different canonical only for a deliberate duplicate, and make sure that target is indexable, returns 200, and canonicals to itself.',
       'Save and deploy.'],
      `View source on several affected pages and confirm each canonical equals that page URL (for this page: ${pageUrl}). Then: ${verifyAudit}`);
    case 'viewport': return S('<meta name="viewport" content="width=device-width, initial-scale=1">','html',HEAD_STEPS,
      `Open the page on a phone (or shrink the browser) — it should fit the screen without zooming. Then: ${verifyAudit}`);
    case 'lang': return S(`<html lang="${escAttr(p.lang||'en')}">`,'html',
      ['Open the page file and find the opening <html> tag at the very top.',
       'Add lang="en" (or your real language code, e.g. "bn" for Bangla, "es" for Spanish) as shown.',
       'Save and deploy.']);
    case 'open-graph': return S([
      `<meta property="og:title" content="${escAttr(p.ogTitle||title)}">`,
      `<meta property="og:description" content="${escAttr(p.ogDescription||desc)}">`,
      `<meta property="og:image" content="${escAttr(p.ogImage||base+'/[your-share-image-1200x630.jpg]')}">`,
      `<meta property="og:url" content="${escAttr(pageUrl)}">`,
      '<meta property="og:type" content="website">'].join('\n'),'html',
      [...HEAD_STEPS,'The og:image must be a real, publicly reachable image URL (1200x630 px works best).'],
      `Share the link in a chat or use a social preview checker — title, description and image should appear. Then: ${verifyAudit}`);
    case 'twitter-card': return S('<meta name="twitter:card" content="summary_large_image">','html',HEAD_STEPS);
    case 'h1': return S(p.h1?.length>1
      ? `<!-- You have ${p.h1.length} h1 headings. Keep ONE as the h1 and demote the rest to h2: -->\n<h1>${escAttr(p.h1[0])}</h1>\n<h2>${escAttr(p.h1[1])}</h2>`
      : `<h1>${escAttr(p.title||title)}</h1>`,'html',
      ['Open the page file and find where the main heading belongs, near the top of <body>.',
       p.h1?.length>1?'Keep the most important heading as <h1> and change every other <h1> to <h2>.':'Paste the <h1> above and edit the words so it says exactly what this page is about.',
       'Save and deploy.']);
    case 'heading-order': return S(`<!-- Problem: ${check.detail}. Nest headings in order, never skip a level: -->\n<h1>Main topic</h1>\n  <h2>Section</h2>\n    <h3>Sub-section</h3>\n  <h2>Next section</h2>`,'html',
      ['Open the page file and list your headings in order (h1, h2, h3...).',
       'Where a level is skipped (for example h1 straight to h3), change the deeper heading to the next level down (h2).',
       'Save and deploy.']);
    case 'image-alt': return S('<!-- Give every image alt text that describes it. Example: -->\n<img src="[your-image.jpg]" alt="[Describe this image in a few words]">\n<!-- Decorative images only: alt="" -->','html',
      [`${p.imagesNoAlt||'Some'} image(s) on this page have no alt text. Open the page file and find each <img> tag.`,
       'Add alt="..." describing that exact image (Mendserp will not invent alt text for you).',
       'Save and deploy.']);
    case 'image-dimensions': return S('<!-- Add the real width and height of each image (in pixels): -->\n<img src="[your-image.jpg]" alt="[description]" width="[1200]" height="[630]">','html',
      [`${p.imagesNoDimensions||'Some'} image(s) have no width/height, so the page jumps while they load.`,
       'Open the page file, find each <img> tag, and add its real width and height attributes.',
       'Save and deploy.'],
      `Reload the page slowly (DevTools > Network > Slow 4G) — text should not jump as images load. Then: ${verifyAudit}`);
    case 'schema': case 'schema-types': return S(JSON.stringify({'@context':'https://schema.org','@graph':[
      {'@type':'WebSite',name:p.ogSiteName||title,url:base+'/'},
      {'@type':'Organization',name:p.ogSiteName||title,url:base+'/'}]},null,2)
      .replace(/^/,'<script type="application/ld+json">\n').replace(/$/,'\n</script>'),'html',
      ['This skeleton uses only your existing site name and URL. For richer results, change @type to what the page really is (Article, Product, LocalBusiness, FAQPage...) and add only facts that are true.',
       ...HEAD_STEPS],
      `Paste your page URL into Google's Rich Results Test (search.google.com/test/rich-results) — it should detect the structured data with no errors. Then: ${verifyAudit}`);
    case 'robots-txt': return S(`User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml`,'text',FILE_STEPS('robots.txt'),
      `Open ${base}/robots.txt in your browser — you should see the text above. Then: ${verifyAudit}`);
    case 'sitemap': return S(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}/</loc></url>\n  <url><loc>${base}/[another-page]</loc></url>\n</urlset>`,'xml',
      [...FILE_STEPS('sitemap.xml'),'List every important page URL, one <url> block each.',
       'Add the line `Sitemap: '+base+'/sitemap.xml` to robots.txt, and submit the sitemap in Google Search Console and Bing Webmaster Tools.'],
      `Open ${base}/sitemap.xml in your browser — it should list your URLs with no XML error. Then: ${verifyAudit}`);
    case 'llms-txt': return S(`# ${p.ogSiteName||title}\n\n> ${desc}\n\n## Pages\n- [Home](${base}/)\n- [About](${base}/[about])`,'markdown',FILE_STEPS('llms.txt'),
      `Open ${base}/llms.txt in your browser — you should see the text above. Then: ${verifyAudit}`);
    case 'favicon': case 'favicon-sizes': return S([
      '<link rel="icon" href="/favicon.ico" sizes="32x32">',
      '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'].join('\n'),'html',
      ['Put your icon files (favicon.ico, favicon.svg, apple-touch-icon.png 180x180) in your site root.',
       ...HEAD_STEPS],
      `Reload the page — your icon should show in the browser tab. Then: ${verifyAudit}`);
    case 'indexable': return S('<!-- Remove this line (or the word noindex) so search engines may index the page: -->\n<meta name="robots" content="noindex">\n<!-- Keep it only on pages that must stay hidden (admin, thank-you pages). -->','html',
      ['Open the page file and find <meta name="robots" ...> in <head>.',
       'Delete the whole line, or remove just the word noindex from its content.',
       'Save and deploy.'],
      `View source and confirm noindex is gone. Then request indexing in Google Search Console (URL Inspection > Request Indexing). Also: ${verifyAudit}`);
    case 'https': return S(`# Your page is served over plain HTTP. Turn on HTTPS at your host, then force it.\n# Most hosts (Vercel, Netlify, Cloudflare, cPanel) do this in one click:\n#   1. Enable the free SSL/TLS certificate for your domain.\n#   2. Turn on "Force HTTPS" / redirect http -> https.\n# Your URL should become: ${pageUrl.replace(/^http:/,'https:')}`,'bash',
      ['Open your hosting control panel and enable the free SSL certificate (Let\'s Encrypt) for your domain.',
       'Turn on the "Force HTTPS" redirect so every http:// visit goes to https://.',
       'Update any hard-coded http:// links in your pages to https://.'],
      `Open ${pageUrl.replace(/^http:/,'https:')} — the browser should show a padlock with no warning. Then: ${verifyAudit}`);
    case 'broken-internal-links': return S(`<!-- These internal links point to pages that do not exist:\n${(ctx.broken||[]).map(b=>`     ${typeof b==='string'?b:`${b.page} -> ${b.href}`}`).join('\n')||'     '+check.detail}\n     Fix each href to a real page, or remove the link. Example: -->\n<a href="/[real-page]">[link text]</a>`,'html',
      ['Open the page file(s) named above and find each broken <a href="...">.',
       'Point it at the correct existing page, or delete the link if the page is gone for good.',
       'Save and deploy.']);
    case 'duplicate-titles': return S(`<!-- Same title on several pages: ${check.detail}\n     Give each page its own title, e.g.: -->\n<title>[This Page Topic] | ${escAttr(p.ogSiteName||'[Your Site Name]')}</title>`,'html',
      ['Open each page listed above.',...HEAD_STEPS.slice(1),
       'Make every title unique: page topic first, then your site name.']);
    case 'duplicate-descriptions': return S(`<!-- Same meta description on several pages: ${check.detail}\n     Give each page its own, e.g.: -->\n<meta name="description" content="[What THIS page offers, in 50-160 characters]">`,'html',
      ['Open each page listed above.',
       'Replace the meta description with one written for that page only (50-160 characters).',
       'Save and deploy.']);
    case 'page-weight': return S(`# This page's HTML is ${check.detail.split(' ')[0]} KB (aim <= 100 KB).\n# Biggest wins, in order:\n#   1. Move inline <style>/<script> blocks into external .css/.js files.\n#   2. Lazy-load below-the-fold images:  <img loading="lazy" ...>\n#   3. Turn on gzip/brotli compression at your host/CDN.\n#   4. Remove unused CSS/JS and duplicate markup.`,'bash',
      ['Open the page file and move large inline <style> and <script> blocks into external files.',
       'Add loading="lazy" to images below the first screen.',
       'Enable gzip/brotli compression in your host or CDN settings, then deploy.'],
      `Run the page through PageSpeed Insights (pagespeed.web.dev) and compare. Then: ${verifyAudit}`);
    case 'render-blocking': return S('<!-- Add defer (or async) to head scripts so the page paints first: -->\n<script src="/[your-script.js]" defer></script>\n<!-- Or move the script to just before </body>. -->','html',
      ['Open the page file and find <script> tags inside <head> without async/defer.',
       'Add defer to each one (keep the order if scripts depend on each other), or move them to the end of <body>.',
       'Test the page still works, then deploy.'],
      `Run PageSpeed Insights (pagespeed.web.dev) — "render-blocking resources" should drop. Then: ${verifyAudit}`);
    case 'hreflang': return S([
      `<link rel="alternate" hreflang="en" href="${base}/">`,
      `<link rel="alternate" hreflang="bn" href="${base}/bn/">`,
      `<link rel="alternate" hreflang="x-default" href="${base}/">`].join('\n'),'html',
      ['Use valid codes only: language (en, bn) or language-region (en-us), plus x-default for the fallback.',
       'Put the full set of hreflang links on EVERY language version, each pointing at all the others (reciprocal).',
       ...HEAD_STEPS.slice(0,1),'Paste the corrected links in <head>, save, and deploy.']);
    case 'word-count': return S(`<!-- This page has ${p.wordCount??'very few'} words (aim 300+ that truly answer the search).\n     Outline that earns rankings and AI citations:\n     1. Direct answer in the first paragraph.\n     2. H2 sections for each sub-question visitors ask.\n     3. Real examples, prices, steps or proof — only facts that are true.\n     4. FAQ at the end with the questions customers actually ask. -->`,'html',
      ['Write the missing content for humans first: answer the search intent fully, in your own words.',
       'Use one h1, then h2 sections; link to related pages on your site.',
       'Save and deploy. Do not pad with repeated keywords — that hurts.']);
    case 'internal-links': return S('<!-- Link to related pages on your own site with descriptive words: -->\n<p>See also our <a href="/[related-page]">[descriptive link text]</a>.</p>','html',BODY_STEPS);
    case 'external-links': return S('<!-- Cite a credible source where you make a claim: -->\n<p>According to <a href="https://[credible-source.example/page]" rel="noopener">[source name]</a>, ...</p>','html',BODY_STEPS);
    case 'robots-crawlers': return S(`# Problem: ${check.detail}\n# Remove "Disallow: /" for search crawlers. Safe robots.txt:\nUser-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml`,'text',
      ['Open robots.txt in your site root.',
       'Delete the "Disallow: /" rule under Googlebot/Bingbot/YandexBot/Baiduspider (or under User-agent: *). Blocking AI crawlers (GPTBot, PerplexityBot, CCBot) is your choice — remove those blocks too if you want AI-answer visibility.',
       'Save and deploy.'],
      `Open ${base}/robots.txt and confirm no search crawler is disallowed. Then test in Google Search Console (Settings > robots.txt). Also: ${verifyAudit}`);
    case 'js-rendering': {
      const fw=p.framework||'your framework';
      const fwSteps={
        'Next.js':['Make sure this page is server-rendered or static: avoid "use client" on the whole page; fetch data in a Server Component or generateStaticParams.',
          'Export metadata (export const metadata / generateMetadata) so title, description and Open Graph are in the served HTML.'],
        'Nuxt':['Keep ssr: true in nuxt.config (do not set ssr: false for public pages).',
          'Use useSeoMeta()/useHead() so title, description and Open Graph render on the server.'],
        'Astro':['Astro renders static HTML by default — check for client:only components hiding the main content and remove client:only where the content matters.',
          'Put title/description/Open Graph in the layout <head> so they are in the served HTML.'],
        'Angular':['Enable Angular SSR/prerendering (@angular/ssr) for public routes so crawlers get real HTML.',
          'Set title/meta with the Title and Meta services during server rendering.'],
        'Vite SPA':['A plain Vite SPA serves an empty shell. Add prerendering/SSG (for example vite-ssg or a prerender plugin) for public pages, or move public pages to SSR.',
          'At minimum put title, description and Open Graph tags directly in index.html.'],
      }[fw]||['Render the main content on the server (SSR) or at build time (SSG/prerender) so the served HTML contains the real text.',
          'Put title, description and Open Graph tags in the served HTML, not only in JavaScript.'];
      return S(`<!-- Evidence: ${check.detail}\n     Detected: ${fw}. View-source (Ctrl+U) should show your real heading and text,\n     not just an empty shell like <div id="root"></div>. -->`,'html',
        fwSteps.concat(['Deploy, then open the page and press Ctrl+U (view source): your h1 and main text must be visible in the raw HTML.']),
        `View-source must show the real content without running JavaScript. Then: ${verifyAudit}`);
    }
    case 'hreflang-reciprocal': return S([
      `<!-- Every language version must list the FULL set, linking to all the others,`,
      `     plus x-default. Problem found: ${check.detail} -->`,
      `<link rel="alternate" hreflang="en" href="${base}/">`,
      `<link rel="alternate" hreflang="bn" href="${base}/bn/">`,
      `<link rel="alternate" hreflang="x-default" href="${base}/">`].join('\n'),'html',
      ['Open EVERY language version of this page (not just this one).',
       'Paste the identical full hreflang set into the <head> of each version, with absolute URLs.',
       'Make sure one entry is hreflang="x-default" pointing at your fallback version.',
       'Save and deploy all versions together.']);
    case 'crawl-status': return S(`# Evidence: ${check.detail}\n# For each failing URL: restore the page (200), or 301-redirect it to the\n# closest live equivalent, and update every internal link to the final URL.\n# Example (Apache):  Redirect 301 /old-page /new-page\n# Example (Nginx):   location = /old-page { return 301 /new-page; }`,'bash',
      ['Open each failing URL from the crawl table and confirm the status in your browser (DevTools > Network).',
       'If the page should exist, fix the server/template error so it returns 200.',
       'If it moved or is gone, add a single 301 redirect to the closest live page and update internal links to point straight there.',
       'Remove dead URLs from sitemap.xml. Deploy.'],
      `Re-run the crawl and confirm every listed URL returns 200:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'crawl-redirects': return S(`# Evidence: ${check.detail}\n# Collapse every chain to ONE hop: point the first URL (and every internal\n# link) straight at the final destination. Loops must be broken at the\n# server rule that sends the URL back to itself.`,'bash',
      ['Follow each chain in the crawl table hop by hop (curl -I <url> shows each Location).',
       'Change the first redirect rule to target the final URL directly; delete intermediate hops.',
       'For a loop, find the two rules pointing at each other and keep only the one that lands on a live 200 page.',
       'Update internal links and sitemap.xml to the final URLs. Deploy.'],
      `Re-run the crawl — redirect chains should be 0-1 hops, loops gone:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'crawl-indexability': return S(`# Evidence: ${check.detail}\n# Decide per URL: index it (remove the block) or hide it (remove it from\n# sitemap.xml and internal links). Never send both signals.\n# Remove as needed:  <meta name="robots" content="noindex">\n#                    X-Robots-Tag: noindex   (server header)\n#                    Disallow: /path         (robots.txt)`,'bash',
      ['For each URL in the evidence, decide: should this page be in search results?',
       'If yes: remove the noindex meta/header or the robots.txt Disallow that blocks it.',
       'If no: keep the block, but remove the URL from sitemap.xml and from internal links.',
       'Deploy all changes together so signals stop contradicting each other.'],
      `Re-run the crawl and confirm no sitemap/linked URL is blocked or noindex:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'crawl-canonical-chain': return S(`<!-- Evidence: ${check.detail}\n     Point every canonical DIRECTLY at the final indexable 200 URL: -->\n<link rel="canonical" href="${base}/[final-page]">`,'html',
      ['Open each page named in the evidence and read its canonical tag.',
       'Replace the canonical href with the final destination URL itself — never a redirect, error, noindex page or another canonical.',
       'Make sure the target page canonicals to itself and returns 200.',
       'Save and deploy every page in the chain together.'],
      `Re-run the crawl — canonical chains should be length 1 (self) with no loops:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'crawl-orphans': return S(`<!-- Evidence: ${check.detail}\n     Link each orphan from a related, already-indexed page: -->\n<p>See also <a href="/[orphan-page]">[descriptive link text]</a>.</p>`,'html',
      ['Pick a related hub/category page that already gets traffic and internal links.',
       'Add a descriptive internal link to each orphan page from that hub (and from related articles).',
       'For deep pages (4+ clicks from home), add a shortcut link from a shallower page.',
       'If a page is deliberately unlinked, remove it from sitemap.xml instead. Deploy.'],
      `Re-run the crawl — orphans should show inlinks > 0 and depth <= 3:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'crawl-compression': return S(`# Evidence: ${check.detail}\n# Turn on gzip/brotli for HTML at your host/CDN. Examples:\n# Nginx:   gzip on; gzip_types text/html text/css application/javascript;\n# Apache:  AddOutputFilterByType DEFLATE text/html text/css application/javascript\n# Vercel/Netlify/Cloudflare: compression is on by default — check you did\n# not disable it, and that no proxy strips Content-Encoding.`,'bash',
      ['Open your host/CDN settings and enable gzip or brotli compression for text/html.',
       'If you manage the server, add the config above and reload it.',
       'Deploy / purge the CDN cache.'],
      `curl -sI -H "Accept-Encoding: gzip, br" ${base}/ | grep -i content-encoding — it should show gzip or br. Then re-run the crawl.`);
    case 'sitemap-deep': return S(`<!-- Evidence: ${check.detail}\n     Keep only canonical, indexable, 200 URLs on this host, e.g.: -->\n<url><loc>${base}/</loc><lastmod>[YYYY-MM-DD of last real change]</lastmod></url>`,'xml',
      ['Regenerate sitemap.xml from your CMS/build so it lists only live canonical pages.',
       'Remove redirects, 4xx/5xx, noindex, robots-blocked, duplicate and other-host URLs.',
       'Fix lastmod to the date content really changed (or drop it); priority must be 0.0-1.0, changefreq a valid value.',
       'Reference the sitemap in robots.txt with its full https URL, deploy, and resubmit in Search Console / Bing Webmaster.'],
      `Re-run the crawl — sitemap-deep should pass with every listed URL indexable:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'robots-deep': return S(`# Evidence: ${check.detail}\n# A clean robots.txt looks like:\nUser-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml`,'text',
      ['Open robots.txt at your site root and fix each line named in the evidence.',
       'Sitemap: lines must be full absolute URLs; Disallow/Allow paths must start with / (or be empty).',
       'Remove blocks on search crawlers for content you want indexed; keep deliberate admin/checkout blocks.',
       'Save and deploy.'],
      `Open ${base}/robots.txt to confirm, then re-run the crawl:\nnode scripts/audit.mjs ${base} --crawl`);
    case 'schema-deep': return S(`<!-- Evidence: ${check.detail}\n     Add the missing required fields with TRUE facts only. Example skeleton\n     (adapt @type and fields to the evidence): -->\n<script type="application/ld+json">\n{"@context":"https://schema.org","@type":"[Type]","name":"[real name]","url":"${pageUrl}"}\n</script>`,'html',
      ['Open the page named in the evidence and find its JSON-LD block.',
       'Add each missing required field with real facts (never invented ratings, prices or reviews); remove deprecated types.',
       'Keep @context as https://schema.org and one clear @type per entity.',
       'Save and deploy.'],
      `Paste the page URL into Google's Rich Results Test — the type should be detected with no missing-field errors. Then re-run the crawl.`);
    case 'meta-charset': return S('<meta charset="utf-8">','html',['Make this the FIRST line inside <head>, before the title.',...HEAD_STEPS.slice(1)]);
    case 'theme-color': return S('<meta name="theme-color" content="[#071631 your brand colour]">','html',HEAD_STEPS);
    case 'web-manifest': return S('<link rel="manifest" href="/site.webmanifest">','html',[...HEAD_STEPS,'Create site.webmanifest in the root with your real name, short_name, icons (192px and 512px) and theme/background colours.']);
    case 'og-image-absolute': return S(`<meta property="og:image" content="${base}/[your-share-image-1200x630.jpg]">`,'html',HEAD_STEPS);
    case 'twitter-image': return S(`<meta name="twitter:image" content="${escAttr(p.ogImage&&/^https?:/.test(p.ogImage)?p.ogImage:base+'/[your-share-image-1200x630.jpg]')}">`,'html',HEAD_STEPS);
    case 'canonical-absolute': return S(`<link rel="canonical" href="${escAttr(pageUrl)}">`,'html',HEAD_STEPS);
    case 'empty-headings': return S('<!-- Remove empty headings, or give them real text: -->\n<h2>[Real section heading]</h2>','html',BODY_STEPS);
    case 'noopener-links': return S('<a href="[https://external-site.example]" target="_blank" rel="noopener noreferrer">[link text]</a>','html',['Find every target="_blank" link named in the evidence.','Add rel="noopener noreferrer" to each.','Save and deploy.']);
    case 'descriptive-anchors': return S('<!-- Replace vague anchors with destination-describing text: -->\n<a href="/[page]">[What the visitor will find there]</a>','html',BODY_STEPS);
    case 'empty-links': return S('<a href="/[page]" aria-label="[Describe destination]">[visible text or icon]</a>','html',BODY_STEPS);
    case 'duplicate-ids': return S('<!-- Each id must be unique on the page. Rename repeats: -->\n<section id="[unique-name-1]">...</section>\n<section id="[unique-name-2]">...</section>','html',['Find the duplicate ids named in the evidence.','Rename each repeat and update any href="#..." or script that referenced it.','Save and deploy.']);
    case 'iframe-title': return S('<iframe src="[embed-url]" title="[What this embed shows]" loading="lazy"></iframe>','html',BODY_STEPS);
    case 'button-name': return S('<button type="button" aria-label="[What this button does]">[icon]</button>','html',BODY_STEPS);
    case 'skip-link': return S('<a class="skip-link" href="#main">Skip to main content</a>\n<main id="main">...</main>','html',['Put the skip link as the first element inside <body>.','Give your main content wrapper id="main".','Style .skip-link visually hidden until focused. Save and deploy.']);
    case 'image-lazy-loading': return S('<!-- Below-the-fold images only (never the hero/LCP image): -->\n<img src="[image.webp]" alt="[description]" width="[800]" height="[600]" loading="lazy" decoding="async">','html',BODY_STEPS);
    case 'image-srcset': return S('<img src="[image-800.webp]" srcset="[image-400.webp] 400w, [image-800.webp] 800w, [image-1200.webp] 1200w" sizes="(max-width: 640px) 100vw, 800px" alt="[description]" width="[800]" height="[600]">','html',BODY_STEPS);
    case 'modern-image-format': return S('<!-- Convert JPEG/PNG photos to WebP (or AVIF) and reference the new files: -->\n<img src="[image.webp]" alt="[description]" width="[800]" height="[600]">','html',['Convert the images named in the evidence to WebP/AVIF (Squoosh, cwebp, or your CMS image pipeline).','Update the src (and srcset) to the converted files.','Save and deploy.']);
    case 'preconnect-hints': return S('<link rel="preconnect" href="[https://fonts.gstatic.com]" crossorigin>','html',[...HEAD_STEPS,'Add one preconnect per external origin your page loads fonts/scripts/images from — only origins actually used.']);
    case 'font-display': return S('<link href="https://fonts.googleapis.com/css2?family=[Your+Font]&display=swap" rel="stylesheet">','html',['Add &display=swap to every Google Fonts stylesheet URL.','Save and deploy.']);
    case 'meta-refresh': return S('# Replace the meta refresh with a real 301 redirect at your host/server,\n# e.g. Nginx:  return 301 https://[new-url]$request_uri;','bash',['Remove the <meta http-equiv="refresh"> tag.','Add a 301 redirect from the old URL to the new one at your host/CDN.','Deploy and test the old URL.']);
    case 'inline-event-handlers': return S('<button type="button" id="[action-button]">[label]</button>\n<script>document.getElementById("[action-button]").addEventListener("click", () => { /* your code */ });</script>','html',['Move each inline on* handler into a script with addEventListener.','Then a strict Content-Security-Policy becomes possible. Save and deploy.']);
    case 'hash-only-links': return S('<button type="button">[Action label]</button>\n<!-- or a real destination: <a href="/[real-page]">[link text]</a> -->','html',BODY_STEPS);
    default: return S(check.fix,'text',['Open the page file.','Apply the fix above.','Save and deploy.']);
  }
}

// Attach problem/solution/steps/verify (+ fix command for auto checks) to
// every failed check. Passing checks are left untouched.
export function attachSolutions(checks,ctx={}){
  for(const c of checks){
    if(c.status!=='fail'&&!(c.status==='suppressed'&&c.originalStatus==='fail'))continue;
    const help=FIX_HELP[c.id]||{};
    c.problem=`${c.id}: ${c.detail}`;
    c.why=c.why||help.why||'Fixing this helps search engines and AI assistants understand your page.';
    Object.assign(c,solutionFor(c,ctx));
    if((c.effort||help.effort)==='auto')c.command=fixCommand(ctx);
    enrichIssueGuide(c,{page:ctx.url||ctx.target||c.page});
  }
  return checks;
}

// Proof traceability: every check (pass or fail) carries a trace a sceptical
// reader can follow without trusting the score — which page, what was
// observed there, the exact recommended change, why, and how to verify.
// Drift compares these traces before/after, so "improved" always names the
// specific page and the specific change that flipped the check.
export function attachProof(checks,page){
  for(const c of checks){
    c.page=page;
    c.proof={page,check:c.id,status:c.status,severity:c.severity,weight:c.weight,
      observed:c.detail,evidence:c.evidence||`${page} — observed: ${c.detail}`,
      recommendation:c.fix,problem:c.problem||c.detail,why:c.why||(FIX_HELP[c.id]||{}).why||'',exactSolution:c.exactSolution||c.fix,exactChange:c.solution||c.fix,beginnerSteps:c.beginnerSteps||c.steps||[],steps:c.beginnerSteps||c.steps||[],codeExample:c.codeExample||null,verify:c.verify||'Re-run the audit; this check should read pass with the new observed value.'};
  }
  return checks;
}

export const CRITICAL_CHECKS=['indexable','robots-crawlers'];
// A critical failure (noindex / search crawlers blocked) can hide a page
// from search entirely, so it caps the score whatever else passes.
export const CRITICAL_SCORE_CAP=49;
export const severityOf=(id,weight)=>CRITICAL_CHECKS.includes(id)?'critical':weight>=6?'high':weight>=3?'medium':'low';
const C=(id,weight,pass,detail,fix)=>({id,weight,severity:severityOf(id,weight),status:pass?'pass':'fail',detail,fix});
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

// Reciprocal hreflang validation across the audited pages: every alternate
// that points at another audited page must be linked back by that page, and
// the set needs an x-default. Alternates outside the audited set (another
// domain/locale not crawled) are counted as unverified, not failed.
export function hreflangReciprocal(pages){
  const byKey=new Map();
  const aliases=pg=>{
    const keys=new Set();
    if(pg.url)keys.add(normUrl(pg.url));
    let path=null;
    if(pg.url){try{path=new URL(pg.url).pathname;}catch{}}
    if(!path&&pg.path)path='/'+pg.path.replace(/index\.html$/,'');
    if(path){keys.add(path);keys.add(path.replace(/\.html$/,''));keys.add(path.replace(/\/$/,'')||'/');}
    return keys;
  };
  for(const pg of pages)for(const k of aliases(pg))if(!byKey.has(k))byKey.set(k,pg);
  const find=href=>{if(!href)return null;if(byKey.has(normUrl(href)))return byKey.get(normUrl(href));
    try{const path=new URL(href).pathname;
      return byKey.get(path)||byKey.get(path.replace(/\.html$/,''))||byKey.get(path.replace(/\/$/,'')||'/')||null;
    }catch{return null;}};
  const issues=[];let hasHreflang=false,hasXDefault=false,unverified=0;
  for(const pg of pages){
    const alts=pg.hreflangs||[];if(!alts.length)continue;hasHreflang=true;
    if(alts.some(h=>h.lang==='x-default'))hasXDefault=true;
    const selfKeys=aliases(pg);
    for(const h of alts){
      if(h.lang==='x-default')continue;
      const target=find(h.href);
      if(!target){unverified++;continue;}
      if(target===pg)continue;
      const back=(target.hreflangs||[]).some(b=>b.href&&(selfKeys.has(normUrl(b.href))||(()=>{try{const bp=new URL(b.href).pathname;return selfKeys.has(bp)||selfKeys.has(bp.replace(/\.html$/,''))||selfKeys.has(bp.replace(/\/$/,'')||'/');}catch{return false;}})()));
      if(!back)issues.push(`${pg.path||pg.url} -> ${h.href} (${h.lang}) has no hreflang link back`);
    }
  }
  if(hasHreflang&&!hasXDefault)issues.push('no x-default hreflang in the set');
  return {hasHreflang,hasXDefault,issues,unverified};
}

export const UTILITY_PATH_RE=/\/(cart|checkout|wishlist|account|login|register|signup|sign-in|search|thank-you|order-confirmation|admin)(\/|$)/i;
export function isUtilityPath(u){try{return UTILITY_PATH_RE.test(new URL(u,'https://x.local').pathname);}catch{return UTILITY_PATH_RE.test(String(u||''));}}
export function auditHtml(html,{robotsTxt=null,sitemap=null,llmsTxt=null,url=null,pagePath=null,fileSet=null,target=null,base=null,fixTarget=null,xRobotsTag=null,config=null}={}){
  const p=parseHtml(html); let checks=[];
  checks.push(C('title',8,!!p.title,p.title?`"${p.title}"`:'missing','Write a unique, descriptive title.'));
  checks.push(C('title-length',3,!!p.title&&p.title.length>=10&&p.title.length<=60,p.title?`${p.title.length} chars (aim 10-60)`:'missing','Keep the title between 10 and 60 characters so it is not cut off in search results.'));
  checks.push(C('meta-description',8,!!p.description,p.description?'present':'missing','Write a meta description that sells the click.'));
  checks.push(C('meta-description-length',3,!!p.description&&p.description.length>=50&&p.description.length<=160,p.description?`${p.description.length} chars (aim 50-160)`:'missing','Keep the meta description between 50 and 160 characters.'));
  checks.push(C('canonical',7,!!p.canonical,p.canonical||'missing','Add a canonical link to the preferred URL.'));
  if(p.canonical&&url){
    const match=normUrl(p.canonical)===normUrl(url);
    let queryVariant=false;try{const cu=new URL(p.canonical,url),uu=new URL(url);queryVariant=!!uu.search&&!cu.search&&cu.origin===uu.origin&&cu.pathname===uu.pathname;}catch{}
    checks.push(C('canonical-match',6,match||queryVariant,match?'canonical matches this page URL':queryVariant?`canonicalised query variant: ${url} canonicalises to clean ${p.canonical} (correct; no separate title needed)`:`canonical ${p.canonical} does not match page URL ${url}`,'Make the canonical point to this page itself, unless this page is a deliberate duplicate of another.'));
  }
  checks.push(C('viewport',5,!!p.viewport,p.viewport||'missing','Add a responsive viewport meta tag.'));
  checks.push(C('lang',2,!!p.lang,p.lang||'missing','Set <html lang="...">.'));
  checks.push(C('open-graph',5,!!(p.ogTitle&&p.ogDescription&&p.ogImage),[p.ogTitle&&'title',p.ogDescription&&'description',p.ogImage&&'image'].filter(Boolean).join(', ')||'missing','Add og:title, og:description and og:image.'));
  checks.push(C('twitter-card',1,!!p.twitterCard,p.twitterCard||'missing','Add twitter:card meta.'));
  checks.push(C('h1',6,p.h1.length===1,`${p.h1.length} h1`,'Use exactly one descriptive h1.'));
  const skips=headingSkips(p.headings);
  checks.push(C('heading-order',3,skips.length===0,skips.length?`skips: ${skips.join(', ')}`:(p.headings.length?p.headings.map(h=>'h'+h).join(' '):'no headings'),'Do not skip heading levels (for example h1 straight to h3); nest headings in order.'));
  checks.push(C('image-alt',5,p.imagesNoAlt===0,`${p.imagesNoAlt}/${p.images} images missing alt`,'Add meaningful alt text to every image.'));
  checks.push(C('image-dimensions',2,p.imagesNoDimensions===0,`${p.imagesNoDimensions}/${p.images} images missing width/height`,'Add width and height attributes to images to prevent layout shift.'));
  checks.push(C('schema',6,p.schemaValid,p.schemaValid?p.schemaTypes.join(', ')||'valid JSON-LD':(p.schemaCount?'invalid JSON-LD':'missing'),'Add valid Schema.org JSON-LD.'));
  checks.push(C('robots-txt',4,robotsTxt!=null,robotsTxt!=null?'present':'missing','Add robots.txt (allow crawling, point to sitemap).'));
  checks.push(C('sitemap',6,sitemap!=null,sitemap!=null?'present':'missing','Add sitemap.xml and reference it in robots.txt.'));
  checks.push(C('llms-txt',1,llmsTxt!=null,llmsTxt!=null?'present':'missing','Add llms.txt (a proposed convention some AI tools read; Google does not use it — low weight, cheap to add).'));
  checks.push(C('favicon',1,p.favicon,p.favicon?'present':'missing','Add a favicon.'));
  const xNoindex=/noindex/i.test(xRobotsTag||'');
  const noindex=/noindex/i.test(p.robotsMeta||'')||xNoindex;
  const utility=isUtilityPath(url||pagePath||'');
  checks.push(C('indexable',10,!noindex||utility,
    noindex&&utility?`intentional noindex on utility page (${xNoindex?'X-Robots-Tag: '+xRobotsTag:p.robotsMeta}) — correct, keep it out of the sitemap`:
    xNoindex?`X-Robots-Tag: ${xRobotsTag}`:(p.robotsMeta||'indexable'),
    utility?'Keep noindex on cart/checkout/wishlist/account/search utility pages and keep them out of the sitemap.':'Remove noindex (meta tag or X-Robots-Tag header) if this page should rank.'));
  if(url)checks.push(C('https',6,url.startsWith('https://'),url,'Serve the site over HTTPS.'));
  const kb=p.htmlBytes/1024;
  checks.push(C('page-weight',3,kb<=100,`${kb.toFixed(1)} KB HTML (aim <= 100 KB; images/scripts not counted)`,'Trim inline HTML/CSS/JS, lazy-load below-the-fold content, and compress responses (gzip/brotli).'));
  checks.push(C('render-blocking',4,p.renderBlocking===0,`${p.renderBlocking} render-blocking script(s) in <head>`,'Add defer/async to head scripts, use type="module", or move them to the end of <body>.'));
  const seenLang=new Set(),dupLang=[];
  for(const h of p.hreflangs){const l=(h.lang||'').toLowerCase();if(seenLang.has(l))dupLang.push(h.lang);seenLang.add(l);}
  const badHreflang=p.hreflangs.filter(h=>!validHreflang(h.lang)||!h.href||!/^https?:\/\//i.test(h.href||''));
  const missingSelf=!!(url&&p.hreflangs.length&&!p.hreflangs.some(h=>h.lang!=='x-default'&&normUrl(h.href)===normUrl(url)));
  const hreflangIssues=[...badHreflang.map(h=>`invalid/relative: ${h.lang} -> ${h.href||'(no href)'}`),
    ...dupLang.map(l=>`duplicate hreflang="${l}"`),
    ...(missingSelf?[`no self-referencing hreflang for ${url}`]:[])];
  checks.push(C('hreflang',4,hreflangIssues.length===0,
    p.hreflangs.length?`${p.hreflangs.map(h=>h.lang).join(', ')}${hreflangIssues.length?` (${hreflangIssues.join('; ')})`:''}`:'none (fine for a single-language site; add for multilingual targeting)',
    'Use valid hreflang codes (en, en-us, bn, x-default) with absolute URLs, include a self-referencing entry, and make every version link back to the others.'));
  checks.push(C('favicon-sizes',1,p.faviconSizes,p.faviconSizes?'sizes/SVG/apple-touch-icon declared':'no favicon sizes declared','Add favicon sizes (e.g. 32x32, 180x180 apple-touch-icon) or an SVG favicon.'));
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
  checks.push(C('external-links',1,external>=1,`${external} external / ${internal} internal links`,'Cite credible external sources where you make claims.'));
  const blocked=blockedCrawlers(robotsTxt);
  checks.push(C('robots-crawlers',8,blocked.search.length===0,
    robotsTxt==null?'no robots.txt — nothing blocked':
    blocked.search.length?`BLOCKED search crawlers: ${blocked.search.join(', ')}${blocked.ai.length?`; AI crawlers blocked: ${blocked.ai.join(', ')}`:''}`:
    `no major search crawler blocked${blocked.ai.length?`; AI crawlers blocked by your choice: ${blocked.ai.join(', ')}`:''}`,
    'Remove Disallow: / for Googlebot/Bingbot/YandexBot/Baiduspider in robots.txt. Blocking AI crawlers (GPTBot, PerplexityBot, CCBot) is your choice — allow them if you want AI-answer visibility.'));
  let broken=[];
  if(fileSet&&pagePath!=null){
    broken=brokenInternalLinks(p.anchors,pagePath,fileSet);
    checks.push(C('broken-internal-links',7,broken.length===0,broken.length?broken.join(', '):'all internal links resolve','Fix or remove internal links that point to pages that do not exist.'));
  }
  const jsShell=detectJsShell(p);
  checks.push(C('js-rendering',6,!jsShell.shell,jsShell.evidence,
    'Server-render or prerender the main content so the served HTML contains real text, title and meta — not only a JavaScript shell.'));
  // Phase C (v2.3.0): 22 new real-evidence checks (batch 1 of the 100).
  const pc=p.phaseC||{};
  checks.push(C('meta-charset',3,/utf-?8/i.test(pc.charset||''),pc.charset?`charset=${pc.charset}`:'no charset declared','Declare <meta charset="utf-8"> first in <head> so Bangla/non-English text never mangles.'));
  checks.push(C('theme-color',1,!!pc.themeColor,pc.themeColor||'missing','Add a theme-color meta with your brand colour for mobile browser chrome.'));
  checks.push(C('web-manifest',1,!!pc.manifest,pc.manifest?'manifest linked':'no web app manifest','Link a site.webmanifest so visitors can install the site to their home screen.'));
  if(p.ogImage)checks.push(C('og-image-absolute',3,!p.ogImage||/^https?:\/\//i.test(p.ogImage),p.ogImage?(/^https?:\/\//i.test(p.ogImage)?'absolute og:image':'relative og:image: '+p.ogImage):'no og:image (see open-graph)','Use a full https:// URL for og:image; social crawlers ignore relative paths.'));
  checks.push(C('twitter-image',1,!!pc.twitterImage,pc.twitterImage||'missing','Add twitter:image so X/Twitter shares show your picture.'));
  if(p.canonical)checks.push(C('canonical-absolute',3,!p.canonical||/^https?:\/\//i.test(p.canonical),p.canonical?(/^https?:\/\//i.test(p.canonical)?'absolute canonical':'relative canonical: '+p.canonical):'no canonical (see canonical)','Make the canonical a full absolute https:// URL.'));
  checks.push(C('empty-headings',2,!pc.emptyHeadings,`${pc.emptyHeadings||0} empty heading(s)`,'Remove empty headings or give them real text.'));
  if(pc.blankLinks)checks.push(C('noopener-links',3,!pc.noopenerBad,`${pc.noopenerBad||0}/${pc.blankLinks||0} target=_blank links missing rel=noopener`,'Add rel="noopener noreferrer" to every target="_blank" link.'));
  checks.push(C('descriptive-anchors',2,!pc.weakAnchors,`${pc.weakAnchors||0} vague anchor(s) like "click here"`,'Replace "click here"/"read more" anchors with text describing the destination.'));
  checks.push(C('empty-links',2,!pc.emptyLinks,`${pc.emptyLinks||0} link(s) with no text or aria-label`,'Give every link visible text or an aria-label.'));
  checks.push(C('duplicate-ids',3,!(pc.dupIds||[]).length,(pc.dupIds||[]).length?`duplicate ids: ${pc.dupIds.join(', ')}`:'all ids unique','Make every id attribute unique on the page.'));
  if(pc.iframes)checks.push(C('iframe-title',2,!pc.iframesNoTitle,`${pc.iframesNoTitle||0}/${pc.iframes||0} iframes missing title`,'Add a title attribute describing each iframe embed.'));
  if(pc.buttons)checks.push(C('button-name',2,!pc.buttonsNoName,`${pc.buttonsNoName||0}/${pc.buttons||0} buttons with no accessible name`,'Give icon-only buttons an aria-label.'));
  checks.push(C('skip-link',1,!!pc.skipLink,pc.skipLink?'skip link present':'no skip-to-content link','Add a skip link as the first element in <body> for keyboard users.'));
  if(p.images>3)checks.push(C('image-lazy-loading',2,p.images<=3||(pc.imagesLazy||0)>=Math.floor((p.images-1)/2),`${pc.imagesLazy||0}/${p.images} images loading=lazy`,'Lazy-load below-the-fold images (never the hero/LCP image).'));
  if(p.images)checks.push(C('image-srcset',2,p.images===0||(pc.imagesSrcset||0)>=Math.ceil(p.images/2),`${pc.imagesSrcset||0}/${p.images} images with srcset`,'Add srcset/sizes so phones download right-sized images.'));
  if(p.images)checks.push(C('modern-image-format',2,p.images===0||(pc.imagesModern||0)>=Math.ceil(p.images/2),`${pc.imagesModern||0}/${p.images} images WebP/AVIF`,'Convert photos to WebP/AVIF for 25-50% smaller files.'));
  const missingPre=(pc.externalOrigins||[]).filter(o=>!(pc.preconnectOrigins||[]).includes(o));
  if((pc.externalOrigins||[]).length)checks.push(C('preconnect-hints',1,missingPre.length===0,missingPre.length?`no preconnect for: ${missingPre.join(', ')}`:'external origins preconnected (or none used)','Add <link rel="preconnect"> for font/CDN origins the page actually loads from.'));
  if((pc.fontLinks||[]).length)checks.push(C('font-display',2,!(pc.fontLinks||[]).some(h=>!/display=swap/i.test(h)),(pc.fontLinks||[]).length?`${pc.fontLinks.length} Google Fonts link(s)`:'no Google Fonts link','Add &display=swap to Google Fonts URLs so text is never invisible while fonts load.'));
  checks.push(C('meta-refresh',3,!pc.metaRefresh,pc.metaRefresh?'meta refresh redirect present':'no meta refresh','Replace meta refresh with a real 301 redirect.'));
  checks.push(C('inline-event-handlers',1,!pc.inlineHandlers,`${pc.inlineHandlers||0} inline on* handler(s)`,'Move inline onclick-style handlers into scripts (enables strict CSP).'));
  checks.push(C('hash-only-links',1,!pc.hashOnlyLinks,`${pc.hashOnlyLinks||0} href="#" placeholder link(s)`,'Replace href="#" with a real destination or a <button>.'));
  // v1.1 project config: weight overrides, custom checks, suppressions.
  // Suppressed checks stay visible (status "suppressed" + written reason)
  // but leave the score denominator.
  if(config)checks=applyConfigToChecks(checks,config,{pagePath:pagePath||(()=>{try{return url?new URL(url).pathname.replace(/^\//,''):null;}catch{return null;}})(),html,parsed:p});
  for(const c of checks)if(!c.evidence)c.evidence=`${url||pagePath||target||'page'} — observed: ${c.detail}`;
  attachSolutions(checks,{p,url,target:target||url,base,fixTarget,broken});
  attachProof(checks,pagePath||url||target||'page');
  return {score:Math.min(scoreOf(checks),checks.some(c=>c.status==='fail'&&c.severity==='critical')?CRITICAL_SCORE_CAP:100),parsed:p,checks,critical:checks.filter(c=>c.status==='fail'&&c.severity==='critical'),brokenLinks:broken,readiness:rankingReadiness(checks),engines:engineReadiness(checks),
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
  Technical:['meta-charset','canonical-absolute','og-image-absolute','meta-refresh','duplicate-ids','canonical','canonical-match','viewport','lang','robots-txt','robots-crawlers','sitemap','indexable','https','broken-internal-links','page-weight','render-blocking','hreflang','hreflang-reciprocal','js-rendering','favicon','favicon-sizes','crawl-status','crawl-redirects','crawl-indexability','crawl-canonical-chain','crawl-orphans','crawl-compression','sitemap-deep','robots-deep'],
  Content:['empty-headings','descriptive-anchors','empty-links','hash-only-links','title','title-length','meta-description','meta-description-length','h1','heading-order','image-alt','image-dimensions','word-count','internal-links','duplicate-titles','duplicate-descriptions'],
  Authority:['external-links','open-graph','twitter-card'],
  'AI-search':['llms-txt','schema','schema-types','schema-deep'],
};
export const ENGINE_GROUPS={
  Google:['indexable','robots-txt','robots-crawlers','sitemap','canonical','viewport','https','schema','page-weight','render-blocking','js-rendering','crawl-status','crawl-redirects','crawl-indexability','crawl-canonical-chain','sitemap-deep','robots-deep','schema-deep'],
  'Bing family (Bing, Yahoo, DuckDuckGo, Ecosia)':['indexable','robots-txt','robots-crawlers','sitemap','canonical','title','meta-description'],
  Yandex:['indexable','robots-txt','robots-crawlers','sitemap','canonical','lang','hreflang'],
  Baidu:['indexable','robots-txt','robots-crawlers','sitemap','title','meta-description','lang','hreflang'],
  'AI answers (ChatGPT, Perplexity, Gemini, Copilot)':['llms-txt','schema','schema-types','heading-order','word-count','robots-crawlers','js-rendering'],
};
function groupScores(checks,groups){
  const out={};
  for(const [name,ids] of Object.entries(groups)){
    const rel=scoredChecks(checks).filter(c=>ids.includes(c.id));
    const total=rel.reduce((a,c)=>a+c.weight,0),got=rel.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
    out[name]=total?Math.round(got/total*100):null;
  }
  return out;
}
export const rankingReadiness=checks=>groupScores(checks,READINESS_GROUPS);
export const engineReadiness=checks=>groupScores(checks,ENGINE_GROUPS);

export function criticalSummary(pages,siteChecks=[]){
  const byId=new Map();
  const add=(c,page)=>{if(c.status!=='fail'||c.severity!=='critical')return;
    const cur=byId.get(c.id)||{...c,pages:0,affectedPages:[]};cur.pages++;
    if(page)cur.affectedPages.push(page);byId.set(c.id,cur);};
  for(const pg of pages)for(const c of pg.checks)add(c,pg.path);
  for(const c of siteChecks)add(c,null);
  return [...byId.values()];
}

// Multi-page audit of a site folder. Cap: first 100 HTML pages.
export async function auditSite(dir,{base=null,cap=100,config=null}={}){
  const root=resolve(dir);
  const grab=async n=>{try{return await readFile(join(root,n),'utf8');}catch{return null;}};
  const [robotsTxt,sitemap,llmsTxt]=await Promise.all([grab('robots.txt'),grab('sitemap.xml'),grab('llms.txt')]);
  const fileSet=new Set((await listAllFiles(root)).map(f=>posixRel(root,f)));
  const allPages=await listHtml(root);
  const ignoredPages=config?allPages.map(f=>posixRel(root,f)).filter(rel=>isIgnored(config,rel)):[];
  const files=allPages.filter(f=>!isIgnored(config,posixRel(root,f))).slice(0,cap);
  const cleanBase=base?base.replace(/\/$/,''):null;
  const pages=await mapLimit(files,16,async file=>{
    const pagePath=posixRel(root,file);
    const html=await readFile(file,'utf8');
    const urlPath=pagePath==='index.html'?'':pagePath.replace(/index\.html$/,'');
    const url=cleanBase?`${cleanBase}/${urlPath}`:null;
    const r=auditHtml(html,{robotsTxt,sitemap,llmsTxt,url,pagePath,fileSet,target:dir,base:cleanBase,fixTarget:dir,config});
    return {path:pagePath,url,score:r.score,checks:r.checks,topFixes:r.topFixes,brokenLinks:r.brokenLinks,
      hreflangs:r.parsed.hreflangs,title:r.parsed.title,description:r.parsed.description};
  });
  const dupes=key=>{
    const map=new Map();
    for(const pg of pages){const v=(pg[key]||'').trim().toLowerCase();if(!v)continue;
      if(!map.has(v))map.set(v,[]);map.get(v).push(pg.path);}
    return [...map.entries()].filter(([,ps])=>ps.length>1).map(([value,ps])=>({value,pages:ps}));
  };
  const duplicateTitles=dupes('title'), duplicateDescriptions=dupes('description');
  const brokenLinks=pages.flatMap(pg=>pg.brokenLinks.map(href=>({page:pg.path,href})));
  let siteChecks=[
    C('duplicate-titles',6,duplicateTitles.length===0,
      duplicateTitles.length?duplicateTitles.map(d=>`"${d.value}" on ${d.pages.join(', ')}`).join('; '):'all titles unique',
      'Give every page a unique title.'),
    C('duplicate-descriptions',4,duplicateDescriptions.length===0,
      duplicateDescriptions.length?duplicateDescriptions.map(d=>`same description on ${d.pages.join(', ')}`).join('; '):'all descriptions unique',
      'Give every page a unique meta description.'),
    C('broken-internal-links',7,brokenLinks.length===0,
      brokenLinks.length?brokenLinks.map(b=>`${b.page} -> ${b.href}`).join('; '):'all internal links resolve',
      'Fix or remove internal links that point to pages that do not exist.'),
  ];
  const reciprocal=hreflangReciprocal(pages);
  if(reciprocal.hasHreflang)siteChecks.push(C('hreflang-reciprocal',5,reciprocal.issues.length===0,
    reciprocal.issues.length?reciprocal.issues.join('; '):`all audited alternates link back and x-default is present${reciprocal.unverified?` (${reciprocal.unverified} alternate(s) outside the audited pages, unverified)`:''}`,
    'Put the identical full hreflang set (including x-default) on every language version so each version links back to the others.'));
  if(config)siteChecks=applyConfigToChecks(siteChecks,config,{pagePath:'(site-wide)',custom:false});
  for(const c of siteChecks)if(!c.evidence)c.evidence=`site (${pages.length} pages) — observed: ${c.detail}`;
  attachSolutions(siteChecks,{base:cleanBase,target:dir,fixTarget:dir,broken:brokenLinks});
  attachProof(siteChecks,'(site-wide)');
  const avg=pages.length?pages.reduce((a,p)=>a+p.score,0)/pages.length:0;
  const rawScore=Math.round(avg*0.85+scoreOf(siteChecks)*0.15);
  const score=criticalSummary(pages,siteChecks).length?Math.min(rawScore,CRITICAL_SCORE_CAP):rawScore;
  const fixCounts=new Map();
  for(const pg of pages)for(const f of pg.topFixes){
    const cur=fixCounts.get(f.id)||{...f,pages:0,affectedPages:[]};cur.pages++;
    cur.affectedPages.push(pg.path);fixCounts.set(f.id,cur);}
  const siteFailIds=new Set(siteChecks.filter(c=>c.status==='fail').map(c=>c.id));
  const topFixes=[...siteChecks.filter(c=>c.status==='fail').map(c=>({...c,pages:pages.length})),
    ...[...fixCounts.values()].filter(f=>!siteFailIds.has(f.id)).sort((a,b)=>b.weight*b.pages-a.weight*a.pages)].slice(0,10).map(enrichFix);
  const allChecks=[...pages.flatMap(pg=>pg.checks),...siteChecks];
  return {site:true,score,critical:criticalSummary(pages,siteChecks),pageCount:pages.length,totalPages:allPages.length,capped:allPages.length-ignoredPages.length>cap,ignoredPages,
    readiness:rankingReadiness(allChecks),engines:engineReadiness(allChecks),
    pages,siteChecks,duplicateTitles,duplicateDescriptions,brokenLinks,topFixes,
    checks:siteChecks};
}

// Check-name translations live in scripts/lib/i18n.mjs (bn/es/hi/pt/fr/de).



// Visual percentage bar for Markdown reports: ████████░░░░░░░░░░░░ 42%
export const progressBar=(pct,width=20)=>{
  if(pct==null||Number.isNaN(pct))return '░'.repeat(width)+'  —';
  const filled=Math.max(0,Math.min(width,Math.round(pct/100*width)));
  return '█'.repeat(filled)+'░'.repeat(width-filled)+` ${pct}%`;
};
function renderVisualSummary(result){
  const lines=[`## Visual summary\n`,`\`\`\`text`,`Overall score  ${progressBar(result.score)}`];
  if(result.crawl)lines.push(`${'Crawl health'.padEnd(14)} ${progressBar(result.crawl.health)}`);
  if(result.readiness)for(const [k,v] of Object.entries(result.readiness))
    lines.push(`${k.padEnd(14)} ${progressBar(v)}`);
  if(result.engines){lines.push('');
    for(const [k,v] of Object.entries(result.engines))
      lines.push(`${k.split(' (')[0].padEnd(14)} ${progressBar(v)}`);}
  lines.push('```','');
  return lines.join('\n')+'\n';
}
function solutionBlock(c,indent='   '){
  if(!c.solution&&!c.exactSolution)return '';
  enrichIssueGuide(c);
  const steps=(c.beginnerSteps||[]).map((st,i)=>`${indent}${i+1}. ${st}`).join('\n');
  return `\n${indent}- **Problem:** ${c.problem||c.detail}`
    +(c.evidence?`\n${indent}- **Evidence:** ${c.evidence}${c.affectedPages&&c.affectedPages.length?` (affected pages: ${c.affectedPages.join(', ')})`:''}`:'')
    +`\n${indent}- **Why:** ${c.why}`
    +`\n${indent}- **Exact Solution:** ${c.exactSolution}`
    +`\n${indent}- **Code example:**\n\n\`\`\`${c.codeExample.language||'text'}\n${c.codeExample.code}\n\`\`\``
    +(steps?`\n${indent}- **A-to-Z beginner steps:**\n${steps}`:'')
    +(c.command?`\n${indent}- **Or let Mendserp apply it** (dry-run first, approve, then --write):\n\n\`\`\`bash\n${c.command}\n\`\`\``:'')
    +(c.verify?`\n${indent}- **Verify:** ${c.verify}`:'');
}
function renderCritical(result){
  const crit=result.critical||[];
  if(!crit.length)return '';
  return `## 🔴 Critical warnings — fix these first\n\n${crit.map(c=>`- **${c.id}**${c.pages&&c.pages>1?` (${c.pages} pages)`:''}: ${c.detail}${solutionBlock(c,'  ')}`).join('\n')}\n\n_These can hide your pages from search entirely, whatever the score says._\n\n`;
}
function renderFixes(result){
  if(!result.topFixes.length)return 'Nothing to fix. 🎉';
  return result.topFixes.map((c,i)=>`${i+1}. **${c.id}**${c.pages&&c.pages>1?` (${c.pages} pages)`:''} — ${c.fix}\n   - Impact: **${c.impact}** · Effort: **${c.effort==='auto'?'auto (Mendserp can fix it)':'manual (needs your content)'}**${solutionBlock(c)}`).join('\n');
}
// Every failed check (not just the top 10), Problem -> Solution. Site reports
// group repeats by check id and say how many pages are affected; the JSON
// output keeps every per-page instance.
function renderProblemSolution(result){
  let failed;
  if(result.site){
    const byId=new Map();
    for(const pg of result.pages)for(const c of pg.checks)if(c.status==='fail'){
      const cur=byId.get(c.id)||{...c,pages:0,affectedPages:[]};cur.pages++;
      cur.affectedPages.push(pg.path);byId.set(c.id,cur);}
    for(const c of result.siteChecks)if(c.status==='fail'&&!byId.has(c.id))byId.set(c.id,{...c,pages:result.pageCount});
    failed=[...byId.values()].sort((a,b)=>b.weight-a.weight);
  }else failed=result.checks.filter(c=>c.status==='fail');
  if(!failed.length)return '';
  const items=failed.map(c=>`### ❌ ${c.id}${c.pages&&c.pages>1?` (${c.pages} pages)`:''}${solutionBlock(c,'')}`).join('\n\n');
  return `## Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify (every failed check)\n\n${items}\n\n`;
}
// Recommendation -> page -> observed -> exact change -> verify, for every
// failed check instance. This is the audit trail behind the score.
export function proofTraces(result){
  const out=[];
  const add=(checks,page)=>{for(const c of checks||[])if(c.status==='fail')
    out.push(c.proof||{page:c.page||page,check:c.id,status:c.status,severity:c.severity,weight:c.weight,
      observed:c.detail,evidence:c.evidence||'',recommendation:c.fix,problem:c.problem||c.detail,why:c.why||'',exactSolution:c.exactSolution||c.fix,exactChange:c.solution||c.fix,beginnerSteps:c.beginnerSteps||c.steps||[],codeExample:c.codeExample||null,verify:c.verify||'Re-run the audit.'});};
  if(result.site){for(const pg of result.pages||[])add(pg.checks,pg.path);add(result.siteChecks,'(site-wide)');}
  else add(result.checks,result.target||'page');
  return out.sort((a,b)=>(b.weight||0)-(a.weight||0));
}
function renderProofTrace(result){
  const traces=proofTraces(result);
  if(!traces.length)return '## Proof trace\n\nNo failed checks — nothing to trace. Every recommendation below would name its page, the observed value, and the exact change.\n\n';
  const shown=traces.slice(0,50);
  const rows=shown.map(t=>`| \`${String(t.page).replace(/\|/g,'\\|')}\` | ${t.check} | ${String(t.observed).replace(/\|/g,'\\|')} | ${String(t.recommendation).replace(/\|/g,'\\|')} |`).join('\n');
  return `## Proof trace — recommendation → page → observed → exact change\n\nDo not trust the score; trace it. Each row is one failed check on one specific page, what Mendserp actually observed there, and the recommendation. The full exact change (copy-paste code), why, steps and verify are under Problem → Solution below, and in \`--json\` as \`proof\` on every check. Save a baseline (\`--json > baseline.json\`), apply a change, re-audit, and \`scripts/drift.mjs\` shows the before/after observed values for that page and check — proof of what changed, not just a score moving.\n\n| Page | Check | Observed | Recommendation |\n|---|---|---|---|\n${rows}\n${traces.length>shown.length?`\n_Showing ${shown.length} of ${traces.length} traces; the JSON report contains every one._\n`:''}\n`;
}
function renderReadiness(result){
  if(!result.readiness)return '';
  const rows=Object.entries(result.readiness).map(([k,v])=>`| ${k} | \`${progressBar(v)}\` |`).join('\n');
  const engines=result.engines?`\n### Per-engine readiness\n\n| Engine | Readiness |\n|---|---|\n${Object.entries(result.engines).map(([k,v])=>`| ${k} | \`${progressBar(v)}\` |`).join('\n')}\n`:'';
  return `## Ranking readiness\n\n| Area | Score |\n|---|---|\n${rows}\n${engines}\n_On-page signals only: real authority comes from earned links, reviews and content quality — see docs/RANKING-PLAYBOOK.md. No score guarantees a top position on any engine._\n\n`;
}
function renderNextSteps(result){
  if(!result.topFixes.length)return '## Your next 3 steps\n1. Nothing urgent — re-run Mendserp after your next content change to keep it that way.\n';
  return `## Your next 3 steps\n${nextSteps(result).join('\n')}\n`;
}

// Crawl section (v0.9): BFS link-following crawl evidence — every URL with
// status/depth/inlinks/indexability, plus issues as Problem -> Why ->
// Solution -> Steps -> Verify with proof. Present only for --crawl results.
const mdCell=s=>String(s??'').replace(/\|/g,'\\|');
export function renderCrawlMarkdown(result){
  const c=result.crawl;if(!c)return '';
  const s=c.summary;
  const rows=c.urls.slice(0,100).map(u=>`| ${u.status??'—'} | ${u.depth} | ${u.inlinks} | ${u.indexable?'yes':'no'} | \`${mdCell(u.url)}\`${u.redirectChain?.length?` → ${u.redirectChain.length} redirect(s) → \`${mdCell(u.finalUrl)}\``:''}${u.xRobotsTag?` | X-Robots-Tag: ${mdCell(u.xRobotsTag)}`:''}`).join('\n');
  const issues=c.issues.length?c.issues.map(i=>{enrichIssueGuide(i);return `### ${i.severity==='critical'?'🔴':i.severity==='high'?'🟠':'🟡'} ${i.id} — \`${mdCell(i.url)}\`\n\n- **Problem:** ${i.problem}\n- **Evidence:** ${i.evidence}\n- **Why:** ${i.why}\n- **Exact Solution:** ${i.exactSolution}\n- **Code example:**\n\n\`\`\`${i.solutionLang||'text'}\n${i.solution}\n\`\`\`\n- **A-to-Z beginner steps:**\n${(i.beginnerSteps||i.steps||[]).map((st,n)=>`  ${n+1}. ${st}`).join('\n')}\n- **Verify:** ${i.verify}`;}).join('\n\n')
    :'No crawl issues found. 🎉';
  return `## Crawl — link-following BFS (sitemap seed + internal links)\n\n\`\`\`text\nCrawl health   ${progressBar(c.health)}\nIndexable      ${progressBar(s.crawled?Math.round(s.indexable/s.crawled*100):null)}\n\`\`\`\n\nCrawled **${s.crawled}** URL(s) (max ${c.options.maxPages}, depth <= ${c.options.maxDepth}, concurrency ${c.options.concurrency}, ${c.options.delayMs} ms/host rate limit, robots ${c.options.respectRobots?'respected':'IGNORED by --ignore-robots'}): ${s.ok} returned 200, ${s.errors} error(s), ${s.redirects} redirecting, ${s.indexable} indexable, ${s.orphans} orphan(s), ${s.deep} deep (4+ clicks), ${s.blocked} blocked by SSRF guard/robots. Sitemap seeds: ${s.sitemapUrls} URL(s) from ${s.sitemaps} sitemap file(s). External links seen (not fetched): ${s.externalLinks}. ${s.truncated?'Crawl hit --max-pages; raise it to see the rest.':''}\n\n| Status | Depth | Inlinks | Indexable | URL |\n|---|---|---|---|---|\n${rows}\n${c.urls.length>100?`\n_Showing 100 of ${c.urls.length} crawled URLs; JSON/CSV contain every one._\n`:''}\n### Crawl issues — Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify\n\n${issues}\n\n`;
}
export function renderCrawlHtml(result){
  const c=result.crawl;if(!c)return '';
  const s=c.summary;
  const rows=c.urls.slice(0,100).map(u=>`<tr><td>${u.status??'—'}</td><td>${u.depth}</td><td>${u.inlinks}</td><td>${u.indexable?'yes':'no'}</td><td><code>${escapeHtml(u.url)}</code>${u.redirectChain?.length?`<br><span class="muted">${u.redirectChain.length} redirect(s) → <code>${escapeHtml(u.finalUrl)}</code></span>`:''}${u.xRobotsTag?`<br><span class="muted">X-Robots-Tag: ${escapeHtml(u.xRobotsTag)}</span>`:''}</td></tr>`).join('');
  const issues=c.issues.length?c.issues.map(i=>{enrichIssueGuide(i);return `<h3>${i.severity==='critical'?'🔴':i.severity==='high'?'🟠':'🟡'} ${escapeHtml(i.id)} — <code>${escapeHtml(i.url)}</code></h3><p><strong>Problem:</strong> ${escapeHtml(i.problem)}<br><span class="muted">Evidence: ${escapeHtml(i.evidence)}</span><br><span class="muted">Why: ${escapeHtml(i.why)}</span></p><strong>Exact Solution:</strong> ${escapeHtml(i.exactSolution||i.solution)}<br><strong>Code example:</strong><pre><code>${escapeHtml(i.codeExample?.code||i.solution)}</code></pre><strong>A-to-Z beginner steps:</strong><ol>${(i.beginnerSteps||i.steps||[]).map(st=>`<li>${escapeHtml(st.replace(/`/g,''))}</li>`).join('')}</ol><p><strong>Verify:</strong> ${escapeHtml(i.verify)}</p>`;}).join('')
    :'<p>No crawl issues found. 🎉</p>';
  return `<h2>Crawl — link-following BFS (sitemap seed + internal links)</h2>
<p>Crawl health: <strong>${c.health}%</strong> · Crawled <strong>${s.crawled}</strong> URL(s): ${s.ok} returned 200, ${s.errors} error(s), ${s.redirects} redirecting, ${s.indexable} indexable, ${s.orphans} orphan(s), ${s.deep} deep (4+ clicks), ${s.blocked} blocked. Sitemap seeds: ${s.sitemapUrls} URL(s) from ${s.sitemaps} sitemap file(s). External links seen (not fetched): ${s.externalLinks}.${s.truncated?' Crawl hit --max-pages; raise it to see the rest.':''}</p>
<table><thead><tr><th>Status</th><th>Depth</th><th>Inlinks</th><th>Indexable</th><th>URL</th></tr></thead><tbody>${rows}</tbody></table>
${c.urls.length>100?`<p class="muted">Showing 100 of ${c.urls.length} crawled URLs; JSON/CSV contain every one.</p>`:''}
<h3>Crawl issues — Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify</h3>${issues}`;
}

// v1.1 config transparency: suppressed findings and ignored pages are
// named in the report with their written reason — never silently hidden.
function renderConfigNotes(result){
  const sup=[];
  const collect=(checks,page)=>{for(const c of checks||[])if(c.status==='suppressed')
    sup.push(`- **${c.id}** on \`${page}\` (was ${c.originalStatus}): ${c.suppressedReason}`);};
  if(result.site){for(const pg of result.pages||[])collect(pg.checks,pg.path);collect(result.siteChecks,'(site-wide)');}
  else collect(result.checks,result.target||'page');
  const ignored=result.ignoredPages||[];
  if(!sup.length&&!ignored.length)return '';
  return `## Project config (mendserp.config.json)\n\n`
    +(ignored.length?`Ignored pages (${ignored.length}): ${ignored.map(x=>'\`'+x+'\`').join(', ')}\n\n`:'')
    +(sup.length?`Suppressed checks (${sup.length}) — accepted findings, excluded from the score:\n${sup.join('\n')}\n\n`:'');
}
export function renderReport(result,target,lang='en'){
  if(result.site){
    const pageRows=result.pages.map(p=>`| ${p.score} | \`${p.path}\` | ${p.topFixes.slice(0,3).map(f=>f.id).join(', ')||'—'} |`).join('\n');
    const siteRows=result.siteChecks.map(c=>`| ${c.status==='pass'?'✅':c.status==='suppressed'?'⏸️':'❌'} | ${c.id} | ${c.detail} |`).join('\n');
    const fixes=renderFixes(result);
    const bnSection=localizedSummary(result,lang);
    return `# Mendserp SEO report\n\nTarget: \`${target}\`  \n**Site score: ${result.score}/100** across ${result.pageCount} page${result.pageCount===1?'':'s'}${result.capped?` (first ${result.pageCount} of ${result.totalPages})`:''}\n\n${renderVisualSummary(result)}${renderCritical(result)}## Pages\n\n| Score | Page | Top issues |\n|---|---|---|\n${pageRows}\n\n## Site-wide checks\n\n| | Check | Detail |\n|---|---|---|\n${siteRows}\n\n${renderCrawlMarkdown(result)}${renderConfigNotes(result)}## Top fixes\n${fixes}\n\n${renderProofTrace(result)}${renderProblemSolution(result)}${renderReadiness(result)}${renderNextSteps(result)}${bnSection}\n_Generated by Mendserp. A score is a checklist result, not a ranking guarantee._\n`;
  }
  const rows=result.checks.map(c=>`| ${c.status==='pass'?'✅':c.status==='suppressed'?'⏸️':'❌'} | ${c.id} | ${c.detail} |`).join('\n');
  const fixes=renderFixes(result);
  const bnSection=localizedSummary(result,lang);
  return `# Mendserp SEO report\n\nTarget: \`${target}\`  \n**Score: ${result.score}/100**\n\n${renderVisualSummary(result)}${renderCritical(result)}| | Check | Detail |\n|---|---|---|\n${rows}\n\n${renderConfigNotes(result)}## Top fixes\n${fixes}\n\n${renderProofTrace(result)}${renderProblemSolution(result)}${renderReadiness(result)}${renderNextSteps(result)}${bnSection}\n_Generated by Mendserp. A score is a checklist result, not a ranking guarantee._\n`;
}

export function renderHtmlReport(result,target){
  const scoreColor=result.score>=80?'#16a34a':result.score>=50?'#d97706':'#dc2626';
  const barColor=v=>v==null?'#9ca3af':v>=80?'#16a34a':v>=50?'#d97706':'#dc2626';
  const barHtml=v=>`<div class="bar" role="img" aria-label="${v==null?'no score':v+' percent'}"><div class="bar-fill" style="width:${v==null?0:v}%;background:${barColor(v)}"></div></div>`;
  const checkRows=checks=>checks.map(c=>`<tr><td class="${c.status}">${c.status==='pass'?'✓':c.status==='suppressed'?'⏸':'✗'}</td><td><code>${escapeHtml(c.id)}</code></td><td>${escapeHtml(c.detail)}${c.status==='suppressed'?` <span class="muted">(suppressed: ${escapeHtml(c.suppressedReason||'')})</span>`:''}</td></tr>`).join('');
  const solutionHtml=c=>{enrichIssueGuide(c);return `<br><strong>Problem:</strong> ${escapeHtml(c.problem||c.detail)}${c.evidence?`<br><strong>Evidence:</strong> ${escapeHtml(c.evidence)}${c.affectedPages&&c.affectedPages.length?` (affected pages: ${escapeHtml(c.affectedPages.join(', '))})`:''}`:''}<br><strong>Why:</strong> ${escapeHtml(c.why)}<br><strong>Exact Solution:</strong> ${escapeHtml(c.exactSolution)}<br><strong>Code example:</strong><pre><code>${escapeHtml(c.codeExample.code)}</code></pre><strong>A-to-Z beginner steps:</strong><ol>${c.beginnerSteps.map(st=>`<li>${escapeHtml(st.replace(/`/g,''))}</li>`).join('')}</ol>${c.command?`<strong>Or let Mendserp apply it</strong> (dry-run first, approve, then --write):<pre><code>${escapeHtml(c.command)}</code></pre>`:''}<strong>Verify:</strong> ${escapeHtml(c.verify||'')}`;};
  const fixes=result.topFixes.map(c=>`<li><strong>${escapeHtml(c.id)}</strong>${c.pages&&c.pages>1?` <span class="muted">(${c.pages} pages)</span>`:''} — ${escapeHtml(c.fix)}<br>Impact: <strong>${escapeHtml(c.impact)}</strong> · Effort: <strong>${c.effort==='auto'?'auto (Mendserp can fix it)':'manual (needs your content)'}</strong>${solutionHtml(c)}</li>`).join('')||'<li>Nothing to fix. 🎉</li>';
  const failedById=new Map();
  const collect=(checks,pages)=>{for(const c of checks)if(c.status==='fail'){const cur=failedById.get(c.id)||{...c,pages:0};cur.pages+=pages;failedById.set(c.id,cur);}};
  if(result.site){for(const pg of result.pages)collect(pg.checks,1);collect(result.siteChecks.filter(c=>!failedById.has(c.id)),result.pageCount);}
  else collect(result.checks,1);
  const problemSolution=failedById.size?`<h2>Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify (every failed check)</h2>${[...failedById.values()].sort((a,b)=>b.weight-a.weight).map(c=>`<h3>✗ ${escapeHtml(c.id)}${c.pages>1?` <span class="muted">(${c.pages} pages)</span>`:''}</h3><p>${solutionHtml(c).replace(/^<br>/,'')}</p>`).join('')}`:'';
  const traces=proofTraces(result);
  const proofHtml=`<h2>Proof trace — recommendation → page → observed → exact change</h2><p class="muted">Do not trust the score; trace it. Each row is one failed check on one specific page and what was observed there. Full exact change, why, steps and verify are under Problem → Solution; JSON carries <code>proof</code> on every check, and drift compares before/after observed values per page.</p>${traces.length?`<table><thead><tr><th>Page</th><th>Check</th><th>Observed</th><th>Recommendation</th></tr></thead><tbody>${traces.slice(0,50).map(t=>`<tr><td><code>${escapeHtml(t.page)}</code></td><td><code>${escapeHtml(t.check)}</code></td><td>${escapeHtml(t.observed)}</td><td>${escapeHtml(t.recommendation)}</td></tr>`).join('')}</tbody></table>${traces.length>50?`<p class="muted">Showing 50 of ${traces.length} traces; JSON contains every one.</p>`:''}`:'<p>No failed checks — nothing to trace.</p>'}`;
  const steps=result.topFixes.length?nextSteps(result).map(s=>`<li>${escapeHtml(s.replace(/^\d+\. /,'').replace(/\*\*/g,''))}</li>`).join(''):'<li>Nothing urgent — re-run Mendserp after your next content change.</li>';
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
<title>Mendserp SEO report — ${escapeHtml(target)}</title>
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
ol{line-height:1.65;padding-left:22px}pre{background:#0b1020;color:#e5e7eb;border-radius:10px;padding:14px;overflow-x:auto;font-size:13px;line-height:1.5}h3{margin:22px 0 8px;font-size:16px}
footer{color:#6b7280;font-size:14px}.bar{background:#e5e7eb;border-radius:999px;height:14px;overflow:hidden;min-width:120px}.bar-fill{height:100%;border-radius:999px}@media(prefers-color-scheme:dark){.bar{background:#26304f}}
</style></head><body><main>
<div class="card hero"><div class="score"><div>${result.score}<small>/ 100</small></div></div>
<div style="flex:1;min-width:240px"><h1>Mendserp SEO report</h1><p class="muted">Target: <code>${escapeHtml(target)}</code>${result.site?`<br>Site score across ${result.pageCount} page${result.pageCount===1?'':'s'}`:''}</p>${barHtml(result.score)}<p class="muted">Overall score: <strong>${result.score}%</strong></p></div></div>
${(result.critical&&result.critical.length)?`<div class="card" style="border-color:#dc2626"><h2 style="color:#dc2626;margin-top:0">🔴 Critical warnings — fix these first</h2><ul>${result.critical.map(c=>`<li><strong>${escapeHtml(c.id)}</strong>${c.pages>1?` (${c.pages} pages)`:''}: ${escapeHtml(c.detail)}${solutionHtml(c)}</li>`).join('')}</ul><p class="muted">These can hide your pages from search entirely, whatever the score says.</p></div>`:''}
<div class="card">${body}${renderCrawlHtml(result)}
<h2>Ranking readiness</h2>
<table><thead><tr><th>Area</th><th>Score</th><th style="width:45%"></th></tr></thead><tbody>${Object.entries(result.readiness||{}).map(([k,v])=>`<tr><td>${escapeHtml(k)}</td><td><strong>${v==null?'—':v+'%'}</strong></td><td>${barHtml(v)}</td></tr>`).join('')}</tbody></table>
<h2>Per-engine readiness</h2>
<table><thead><tr><th>Engine</th><th>Readiness</th><th style="width:45%"></th></tr></thead><tbody>${Object.entries(result.engines||{}).map(([k,v])=>`<tr><td>${escapeHtml(k)}</td><td><strong>${v==null?'—':v+'%'}</strong></td><td>${barHtml(v)}</td></tr>`).join('')}</tbody></table>
<p class="muted">On-page signals only — no score guarantees a top position on any engine.</p>
<h2>Top fixes</h2><ol>${fixes}</ol>${proofHtml}${problemSolution}<h2>Your next 3 steps</h2><ol>${steps}</ol></div>
<footer>Generated by Mendserp. A score is a checklist result, not a ranking guarantee.</footer>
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
    const r=auditHtml(html,{robotsTxt,sitemap,llmsTxt,url,target:baseUrl,base:origin});
    let path;try{path=new URL(url).pathname;}catch{path=url;}
    return {path,url,score:r.score,checks:r.checks,topFixes:r.topFixes,brokenLinks:[],
      hreflangs:r.parsed.hreflangs,title:r.parsed.title,description:r.parsed.description};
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
    C('duplicate-titles',6,duplicateTitles.length===0,
      duplicateTitles.length?duplicateTitles.map(d=>`"${d.value}" on ${d.pages.join(', ')}`).join('; '):'all titles unique',
      'Give every page a unique title.'),
    C('duplicate-descriptions',4,duplicateDescriptions.length===0,
      duplicateDescriptions.length?duplicateDescriptions.map(d=>`same description on ${d.pages.join(', ')}`).join('; '):'all descriptions unique',
      'Give every page a unique meta description.'),
  ];
  const reciprocal=hreflangReciprocal(pages);
  if(reciprocal.hasHreflang)siteChecks.push(C('hreflang-reciprocal',5,reciprocal.issues.length===0,
    reciprocal.issues.length?reciprocal.issues.join('; '):`all audited alternates link back and x-default is present${reciprocal.unverified?` (${reciprocal.unverified} alternate(s) outside the audited pages, unverified)`:''}`,
    'Put the identical full hreflang set (including x-default) on every language version so each version links back to the others.'));
  for(const c of siteChecks)c.evidence=`site (${pages.length} pages) — observed: ${c.detail}`;
  attachSolutions(siteChecks,{base:origin,target:baseUrl});
  attachProof(siteChecks,'(site-wide)');
  const avg=pages.reduce((a,p)=>a+p.score,0)/pages.length;
  const siteGot=siteChecks.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
  const siteTotal=siteChecks.reduce((a,c)=>a+c.weight,0);
  const rawScore=Math.round(avg*0.85+(siteTotal?siteGot/siteTotal*100:100)*0.15);
  const score=criticalSummary(pages,siteChecks).length?Math.min(rawScore,CRITICAL_SCORE_CAP):rawScore;
  const fixCounts=new Map();
  for(const pg of pages)for(const f of pg.topFixes){
    const cur=fixCounts.get(f.id)||{...f,pages:0,affectedPages:[]};cur.pages++;
    cur.affectedPages.push(pg.path);fixCounts.set(f.id,cur);}
  const siteFailIds=new Set(siteChecks.filter(c=>c.status==='fail').map(c=>c.id));
  const topFixes=[...siteChecks.filter(c=>c.status==='fail').map(c=>({...c,pages:pages.length})),
    ...[...fixCounts.values()].filter(f=>!siteFailIds.has(f.id)).sort((a,b)=>b.weight*b.pages-a.weight*a.pages)].slice(0,10).map(enrichFix);
  const allChecks=[...pages.flatMap(pg=>pg.checks),...siteChecks];
  return {site:true,remote:true,score,critical:criticalSummary(pages,siteChecks),pageCount:pages.length,totalPages,capped:totalPages>cap,
    readiness:rankingReadiness(allChecks),engines:engineReadiness(allChecks),
    pages,siteChecks,duplicateTitles,duplicateDescriptions,brokenLinks:[],topFixes,checks:siteChecks};
}

export async function loadTarget(target,{allowPrivate=false,fetchImpl=globalThis.fetch,lookupImpl=null}={}){
  if(/^https?:\/\//.test(target)){
    const res=await safeFetch(target,{allowPrivate,fetchImpl,lookupImpl});
    if(res.blocked)throw new Error(res.error+' (use --allow-private only for your own local dev server)');
    if(!res.ok)throw new Error(res.error||`HTTP ${res.status} for ${target}`);
    const origin=new URL(res.finalUrl).origin;
    const [robotsTxt,sitemap,llmsTxt]=await Promise.all([
      fetchTextCached(origin+'/robots.txt',{allowPrivate,fetchImpl,lookupImpl}),
      fetchTextCached(origin+'/sitemap.xml',{allowPrivate,fetchImpl,lookupImpl}),
      fetchTextCached(origin+'/llms.txt',{allowPrivate,fetchImpl,lookupImpl})]);
    return {html:res.body,url:res.finalUrl,isDir:false,robotsTxt,sitemap,llmsTxt,
      xRobotsTag:res.xRobotsTag,redirectChain:res.redirectChain,status:res.status};
  }
  const st=await stat(target); const dir=st.isDirectory()?target:dirname(target);
  const file=st.isDirectory()?join(target,'index.html'):target;
  const html=await readFile(file,'utf8');
  const grab=async n=>{try{return await readFile(join(dir,n),'utf8');}catch{return null;}};
  const [robotsTxt,sitemap,llmsTxt]=await Promise.all([grab('robots.txt'),grab('sitemap.xml'),grab('llms.txt')]);
  return {html,dir,file,isDir:st.isDirectory(),robotsTxt,sitemap,llmsTxt};
}
export {basename};

// CSV report (opens in Excel/Sheets): one row per check instance.
const csvCell=v=>`"${String(v??'').replace(/"/g,'""')}"`;
export function renderCsvReport(result,target){
  const rows=[['target','page','score','check','status','severity','detail','evidence','problem','why','exact_solution','beginner_steps','code_example','code_language','impact','effort','solution','verify','proof_page','proof_observed','proof_exact_change']];
  const numbered=steps=>(steps||[]).map((s,i)=>`${i+1}. ${s}`).join('\n');
  const pushIssue=(page,score,c,section='audit')=>{
    if(c.status==='fail'||(c.status==='suppressed'&&c.originalStatus==='fail')||c.problem)enrichIssueGuide(c,{page});
    rows.push([target,page,score,c.id,c.status||'fail',c.severity||'',c.detail||c.problem||'',c.evidence||'',c.problem||'',c.why||'',c.exactSolution||'',numbered(c.beginnerSteps||c.steps),c.codeExample?.code||c.solution||'',c.codeExample?.language||c.solutionLang||'',c.impact||'',c.effort||'',c.solution||'',c.verify||'',c.proof?.page||page,c.proof?.observed||c.detail||c.evidence||'',c.proof?.exactChange||c.solution||c.fix||'']);
  };
  const push=(page,score,checks)=>{for(const c of checks)pushIssue(page,score,c);};
  if(result.site){for(const pg of result.pages)push(pg.path,pg.score,pg.checks);push('(site-wide)',result.score,result.siteChecks);}
  else push('',result.score,result.checks);
  if(result.crawl){
    for(const u of result.crawl.urls)rows.push([target,u.url,'','crawl-url',u.indexable?'pass':'fail','',
      `status ${u.status??'blocked/error'} depth ${u.depth} inlinks ${u.inlinks} indexable ${u.indexable?'yes':'no'}${u.redirectChain?.length?` redirects ${u.redirectChain.length} -> ${u.finalUrl}`:''}${u.xRobotsTag?` X-Robots-Tag: ${u.xRobotsTag}`:''}${u.contentEncoding?` encoding ${u.contentEncoding}`:' no compression'} bytes ${u.bytes}`,
      u.evidence||'', '', '', '', '', '', '', '', '', '', '', u.url, `status ${u.status??'—'}`, '']);
    for(const i of result.crawl.issues)pushIssue(i.url,'',i,'crawl');
  }
  for(const key of ['intel','logsAi','depth','keywords','suite']){
    const section=result[key];
    for(const i of section?.issues||[])pushIssue(i.page||i.url||key,'',i,key);
  }
  if(result.renderDiff?.issue)pushIssue(result.renderDiff.url||target,'',result.renderDiff.issue,'render');
  return rows.map(r=>r.map(csvCell).join(',')).join('\n')+'\n';
}

// Drift: compare two audit JSON results (baseline vs current), per page and
// per check — not just check ids. Every transition names the page, the
// before/after observed values, and the exact change that was recommended,
// so "improved" is traceable to a specific change on a specific page.
// Honest limit: this proves the checklist state changed; it does not prove
// ranking/traffic causation, and the report says so.
export function compareReports(before,after){
  const instances=r=>{
    const map=new Map();
    const add=(checks,page)=>{for(const c of checks||[]){
      const pg=c.proof?.page||c.page||page||'page';
      map.set(`${pg}\u0000${c.id}`,{page:pg,check:c.id,status:c.status,weight:c.weight||0,
        observed:c.proof?.observed||c.detail||'',evidence:c.evidence||c.proof?.evidence||'',
        recommendation:c.proof?.recommendation||c.fix||'',problem:c.problem||c.proof?.problem||c.detail||'',why:c.why||c.proof?.why||'',exactSolution:c.exactSolution||c.proof?.exactSolution||c.fix||'',exactChange:c.proof?.exactChange||c.solution||c.fix||'',beginnerSteps:c.beginnerSteps||c.proof?.beginnerSteps||c.steps||[],codeExample:c.codeExample||c.proof?.codeExample||null,verify:c.proof?.verify||c.verify||''});}};
    if(r.site){for(const p of r.pages||[])add(p.checks,p.path);add(r.siteChecks,'(site-wide)');}
    else add(r.checks,r.target||'page');
    return map;};
  const b=instances(before),a=instances(after);
  // Old baselines (pre-proof) may name the page differently; if a check has
  // exactly one instance on each side, pair them by check id.
  const count=(m,id)=>[...m.values()].filter(v=>v.check===id).length;
  for(const [key,x] of [...b])if(!a.has(key)&&count(b,x.check)===1&&count(a,x.check)===1){
    const [ak,av]=[...a].find(([,v])=>v.check===x.check);a.delete(ak);a.set(key,{...av,page:x.page});}
  const transitions=[];
  for(const key of new Set([...b.keys(),...a.keys()])){
    const x=b.get(key),y=a.get(key);
    const kind=!x?'added':!y?'removed':x.status==='fail'&&y.status==='pass'?'fixed'
      :x.status==='pass'&&y.status==='fail'?'regressed':y.status==='fail'?'still-failing':'still-passing';
    transitions.push({page:(y||x).page,check:(y||x).check,kind,weight:(y||x).weight,
      before:x?{status:x.status,observed:x.observed,evidence:x.evidence}:null,
      after:y?{status:y.status,observed:y.observed,evidence:y.evidence}:null,
      recommendation:(x||y).recommendation,problem:(y||x).problem,why:(y||x).why,exactSolution:(y||x).exactSolution,exactChange:(x||y).exactChange,beginnerSteps:(y||x).beginnerSteps,codeExample:(y||x).codeExample,verify:(y||x).verify});
  }
  transitions.sort((p,q)=>(q.weight-p.weight)||p.page.localeCompare(q.page)||p.check.localeCompare(q.check));
  const ids=kind=>[...new Set(transitions.filter(t=>t.kind===kind).map(t=>t.check))];
  const fixed=ids('fixed'),regressed=ids('regressed'),stillFailing=ids('still-failing');
  // Score attribution: weight of checks that flipped, named per page above.
  // This explains the checklist delta; it is not a ranking claim.
  const weightOf=kind=>transitions.filter(t=>t.kind===kind).reduce((n,t)=>n+(t.weight||0),0);
  return {scoreBefore:before.score,scoreAfter:after.score,delta:after.score-before.score,
    fixed,regressed,stillFailing,transitions,
    fixedDetails:transitions.filter(t=>t.kind==='fixed'),
    regressedDetails:transitions.filter(t=>t.kind==='regressed'),
    stillFailingDetails:transitions.filter(t=>t.kind==='still-failing'),
    attribution:{fixedWeight:weightOf('fixed'),regressedWeight:weightOf('regressed'),
      note:'Weights of flipped checks explain the checklist score movement. They do not prove ranking or traffic causation.'}};
}
export function renderDrift(d){
  const arrow=d.delta>0?'▲ improved':d.delta<0?'▼ regressed':'■ unchanged';
  const line=t=>`- **${t.check}** on \`${t.page}\`\n  - Before: ${t.before?`${t.before.status} — observed: ${t.before.observed}`:'(not in baseline)'}\n  - After: ${t.after?`${t.after.status} — observed: ${t.after.observed}`:'(not in current)'}\n  - **Problem:** ${t.problem||t.check}\n  - **Why:** ${t.why||''}\n  - **Exact Solution:** ${t.exactSolution||t.exactChange||t.recommendation||''}\n  - **Code example:**\n\n\`\`\`${t.codeExample?.language||'text'}\n${t.codeExample?.code||t.exactChange||''}\n\`\`\`\n  - **A-to-Z beginner steps:**\n${(t.beginnerSteps||[]).map((s,i)=>`    ${i+1}. ${s}`).join('\n')}\n  - **Verify:** ${t.verify||''}`;
  const section=(title,list,empty)=>`## ${title} (${list.length})\n${list.map(line).join('\n')||empty}\n`;
  const fixed=d.fixedDetails||[],regressed=d.regressedDetails||[],still=d.stillFailingDetails||[];
  return `# Mendserp drift report — proof of what changed\n\n\`\`\`text\nBefore  ${progressBar(d.scoreBefore)}\nAfter   ${progressBar(d.scoreAfter)}\n\`\`\`\n\nScore ${d.scoreBefore} → ${d.scoreAfter} (${d.delta>=0?'+':''}${d.delta}) ${arrow}\n\nWhy the score moved: checks worth ${d.attribution?.fixedWeight??0} weight flipped fail → pass, checks worth ${d.attribution?.regressedWeight??0} flipped pass → fail. Each flip below names its page and before/after observed values, so you can trace the improvement to a specific change instead of trusting the number. This proves the checklist state changed — it does not prove ranking or traffic causation.\n\n${section('Fixed — fail → pass, with proof',fixed,'- none')}\n${section('New problems — pass → fail, with proof',regressed,'- none')}\n${section('Still failing',still,'- none')}`;
}

// CI gate (from Reddit feedback: "a clean JSON output + non-zero exit code
// on regressions would be the biggest thing for me, so i can drop it
// straight into CI on deploys"). cleanJsonReport is a small, stable,
// versioned schema — no parsed-HTML blob, no duplicated topFixes — that
// still carries score/pages/checks/siteChecks in the shape compareReports
// reads, so a clean report can itself be saved as the next baseline.
// evaluateGate decides pass/fail; the CLI maps a failed gate to exit 1.
const cleanCheck=(c,page)=>{
  if(c.status==='fail'||(c.status==='suppressed'&&c.originalStatus==='fail'))enrichIssueGuide(c,{page});
  return {id:c.id,status:c.status,severity:c.severity||null,weight:c.weight,...(c.status==='suppressed'?{originalStatus:c.originalStatus,suppressedReason:c.suppressedReason}:{}),...(c.custom?{custom:true}:{}),
  page:c.proof?.page||page||null,detail:c.detail,evidence:c.evidence||null,
  ...(c.problem?{problem:c.problem,why:c.why,exactSolution:c.exactSolution,beginnerSteps:c.beginnerSteps,steps:c.beginnerSteps,codeExample:c.codeExample,solution:c.solution,solutionLang:c.solutionLang,verify:c.verify,guide:c.guide}:{}),
  proof:c.proof?{page:c.proof.page,observed:c.proof.observed,recommendation:c.proof.recommendation,problem:c.proof.problem||c.problem||null,why:c.proof.why||c.why||null,exactSolution:c.proof.exactSolution||c.exactSolution||null,exactChange:c.proof.exactChange,beginnerSteps:c.proof.beginnerSteps||c.beginnerSteps||[],codeExample:c.proof.codeExample||c.codeExample||null,verify:c.proof.verify}:null};
};
const cleanIssue=(i,section)=>{enrichIssueGuide(i);return {section,id:i.id,severity:i.severity||null,page:i.page||i.url||null,problem:i.problem,evidence:i.evidence||null,why:i.why,exactSolution:i.exactSolution,beginnerSteps:i.beginnerSteps,steps:i.beginnerSteps,codeExample:i.codeExample,solution:i.solution,solutionLang:i.solutionLang,verify:i.verify,guide:i.guide,proof:i.proof};};
export function cleanJsonReport(result,target,gate=null){
  const pages=result.site?(result.pages||[]).map(p=>({path:p.path,url:p.url||null,score:p.score,
    checks:(p.checks||[]).map(c=>cleanCheck(c,p.path))})):[];
  const siteChecks=result.site?(result.siteChecks||[]).map(c=>cleanCheck(c,'(site-wide)')):[];
  const checks=result.site?siteChecks:(result.checks||[]).map(c=>cleanCheck(c,target));
  const all=result.site?[...pages.flatMap(p=>p.checks),...siteChecks]:checks;
  return {schemaVersion:1,tool:'mendserp',target,site:!!result.site,score:result.score,
    summary:{checks:all.length,passed:all.filter(c=>c.status==='pass').length,
      failed:all.filter(c=>c.status==='fail').length,
      suppressed:all.filter(c=>c.status==='suppressed').length,
      critical:(result.critical||[]).map(c=>c.id)},
    readiness:result.readiness||null,engines:result.engines||null,
    ...(result.site?{pageCount:result.pageCount,totalPages:result.totalPages,capped:!!result.capped,pages,siteChecks}:{}),
    ...(result.crawl?{crawl:{health:result.crawl.health,summary:result.crawl.summary,options:result.crawl.options,
      urls:result.crawl.urls,issues:result.crawl.issues,
      sitemap:result.crawl.sitemap,robots:result.crawl.robots}}:{}),
    checks,
    issues:[
      ...all.filter(c=>c.status==='fail'||(c.status==='suppressed'&&c.originalStatus==='fail')).map(c=>cleanIssue({...c,page:c.page},'audit')),
      ...(result.crawl?.issues||[]).map(i=>cleanIssue(i,'crawl')),
      ...['intel','logsAi','depth','keywords','suite'].flatMap(key=>(result[key]?.issues||[]).map(i=>cleanIssue(i,key))),
      ...(result.renderDiff?.issue?[cleanIssue(result.renderDiff.issue,'render')]:[]),
    ],
    sections:Object.fromEntries(['intel','logsAi','depth','keywords','suite'].filter(k=>result[k]).map(k=>[k,{kind:result[k].kind,title:result[k].title,health:result[k].health,summary:result[k].summary,issues:(result[k].issues||[]).map(i=>cleanIssue(i,k))}])),
    topFixes:(result.topFixes||[]).map(c=>cleanIssue(c,'audit')),
    ...(gate?{gate}:{})};
}
export function evaluateGate(result,target,{failUnder=null,baseline=null,failOnCritical=false}={}){
  const reasons=[];
  let regressions=[];
  if(failUnder!=null&&result.score<failUnder)
    reasons.push(`score ${result.score} is below --fail-under ${failUnder}`);
  if(failOnCritical&&(result.critical||[]).length)
    reasons.push(`critical check(s) failing: ${[...new Set(result.critical.map(c=>c.id))].join(', ')}`);
  let drift=null;
  if(baseline){
    drift=compareReports(baseline,{...result,target});
    regressions=drift.regressedDetails.map(t=>({page:t.page,check:t.check,
      before:t.before,after:t.after,exactChange:t.exactChange}));
    if(regressions.length)
      reasons.push(`${regressions.length} check(s) regressed vs baseline: ${[...new Set(regressions.map(r=>r.check))].join(', ')}`);
  }
  return {ok:reasons.length===0,reasons,failUnder,
    baselineScore:baseline?baseline.score:null,score:result.score,
    scoreDelta:drift?drift.delta:null,regressions};
}
