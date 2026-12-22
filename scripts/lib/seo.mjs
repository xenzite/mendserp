// Ranklume core — original, zero-dependency SEO checks.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';

export const decode = s => (s||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").trim();
const attr = (tag,name)=>{ const m=tag.match(new RegExp(name+'\\s*=\\s*["\']([^"\']*)["\']','i')); return m?decode(m[1]):null; };
export function parseHtml(html){
  const get=(re)=>{const m=html.match(re);return m?decode(m[1].replace(/<[^>]+>/g,'')):null;};
  const metas=[...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]);
  const metaBy=(key,val)=>{for(const t of metas){if((attr(t,key)||'').toLowerCase()===val)return attr(t,'content');}return null;};
  const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]);
  const imgs=[...html.matchAll(/<img\b[^>]*>/gi)].map(m=>m[0]);
  const schemas=[...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
  let schemaValid=false, schemaTypes=[];
  for(const s of schemas){try{const j=JSON.parse(s);schemaValid=true;const arr=Array.isArray(j)?j:[j];schemaTypes.push(...arr.map(x=>x['@type']).filter(Boolean));}catch{}}
  return {
    title:get(/<title[^>]*>([\s\S]*?)<\/title>/i),
    description:metaBy('name','description'),
    viewport:metaBy('name','viewport'),
    robotsMeta:metaBy('name','robots'),
    ogTitle:metaBy('property','og:title'), ogDescription:metaBy('property','og:description'),
    ogImage:metaBy('property','og:image'), ogType:metaBy('property','og:type'),
    twitterCard:metaBy('name','twitter:card'),
    canonical:(()=>{for(const t of links)if((attr(t,'rel')||'').toLowerCase().includes('canonical'))return attr(t,'href');return null;})(),
    favicon:links.some(t=>(attr(t,'rel')||'').toLowerCase().includes('icon')),
    lang:(()=>{const m=html.match(/<html\b[^>]*>/i);return m?attr(m[0],'lang'):null;})(),
    h1:[...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>decode(m[1].replace(/<[^>]+>/g,''))),
    headings:[...html.matchAll(/<h([1-6])\b/gi)].map(m=>+m[1]),
    images:imgs.length, imagesNoAlt:imgs.filter(t=>!attr(t,'alt')).length,
    schemaCount:schemas.length, schemaValid, schemaTypes,
    textLength:decode(html.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ')).length,
  };
}
const C=(id,weight,pass,detail,fix)=>({id,weight,status:pass?'pass':'fail',detail,fix});
export function auditHtml(html,{robotsTxt=null,sitemap=null,llmsTxt=null,url=null}={}){
  const p=parseHtml(html); const checks=[];
  checks.push(C('title',10,!!p.title&&p.title.length>=10&&p.title.length<=60,p.title?`"${p.title}" (${p.title.length} chars)`:'missing','Write a unique 10–60 character title.'));
  checks.push(C('meta-description',10,!!p.description&&p.description.length>=50&&p.description.length<=160,p.description?`${p.description.length} chars`:'missing','Write a 50–160 character meta description.'));
  checks.push(C('canonical',8,!!p.canonical,p.canonical||'missing','Add a canonical link to the preferred URL.'));
  checks.push(C('viewport',5,!!p.viewport,p.viewport||'missing','Add a responsive viewport meta tag.'));
  checks.push(C('lang',4,!!p.lang,p.lang||'missing','Set <html lang="...">.'));
  checks.push(C('open-graph',8,!!(p.ogTitle&&p.ogDescription&&p.ogImage),[p.ogTitle&&'title',p.ogDescription&&'description',p.ogImage&&'image'].filter(Boolean).join(', ')||'missing','Add og:title, og:description and og:image.'));
  checks.push(C('twitter-card',3,!!p.twitterCard,p.twitterCard||'missing','Add twitter:card meta.'));
  checks.push(C('h1',8,p.h1.length===1,`${p.h1.length} h1`,'Use exactly one descriptive h1.'));
  checks.push(C('image-alt',7,p.imagesNoAlt===0,`${p.imagesNoAlt}/${p.images} images missing alt`,'Add meaningful alt text to every image.'));
  checks.push(C('schema',9,p.schemaValid,p.schemaValid?p.schemaTypes.join(', ')||'valid JSON-LD':(p.schemaCount?'invalid JSON-LD':'missing'),'Add valid Schema.org JSON-LD.'));
  checks.push(C('robots-txt',7,robotsTxt!=null,robotsTxt!=null?'present':'missing','Add robots.txt (allow crawling, point to sitemap).'));
  checks.push(C('sitemap',7,sitemap!=null,sitemap!=null?'present':'missing','Add sitemap.xml and reference it in robots.txt.'));
  checks.push(C('llms-txt',6,llmsTxt!=null,llmsTxt!=null?'present':'missing','Add llms.txt so AI search can understand the site.'));
  checks.push(C('favicon',3,p.favicon,p.favicon?'present':'missing','Add a favicon.'));
  checks.push(C('indexable',5,!/noindex/i.test(p.robotsMeta||''),p.robotsMeta||'indexable','Remove noindex if this page should rank.'));
  if(url)checks.push(C('https',5,url.startsWith('https://'),url,'Serve the site over HTTPS.'));
  const total=checks.reduce((a,c)=>a+c.weight,0), got=checks.filter(c=>c.status==='pass').reduce((a,c)=>a+c.weight,0);
  return {score:Math.round(got/total*100),parsed:p,checks,topFixes:checks.filter(c=>c.status==='fail').sort((a,b)=>b.weight-a.weight).slice(0,10)};
}
const BN={title:'টাইটেল','meta-description':'মেটা ডেসক্রিপশন',canonical:'ক্যানোনিকাল লিংক',viewport:'মোবাইল ভিউপোর্ট',lang:'ভাষা (lang)','open-graph':'সোশ্যাল শেয়ার (Open Graph)','twitter-card':'Twitter কার্ড',h1:'প্রধান হেডিং (H1)','image-alt':'ছবির alt টেক্সট',schema:'Schema ডেটা','robots-txt':'robots.txt',sitemap:'sitemap.xml','llms-txt':'llms.txt (AI সার্চ)',favicon:'ফেভিকন',indexable:'সার্চে দেখানো যাবে কিনা',https:'HTTPS'};
export function renderReport(result,target,lang='en'){
  const rows=result.checks.map(c=>`| ${c.status==='pass'?'✅':'❌'} | ${c.id} | ${c.detail} |`).join('\n');
  const fixes=result.topFixes.map((c,i)=>`${i+1}. **${c.id}** — ${c.fix}`).join('\n')||'Nothing to fix. 🎉';
  const bnSection=lang==='bn'?`\n## আগে যা ঠিক করবেন\nস্কোর: **${result.score}/100**\n${result.topFixes.map((c,i)=>`${i+1}. **${BN[c.id]||c.id}** ঠিক করুন।`).join('\n')||'সব ঠিক আছে। 🎉'}\n`:'';
  return `# Ranklume SEO report\n\nTarget: \`${target}\`  \n**Score: ${result.score}/100**\n\n| | Check | Detail |\n|---|---|---|\n${rows}\n\n## Top fixes\n${fixes}\n${bnSection}\n_Generated by Ranklume. A score is a checklist result, not a ranking guarantee._\n`;
}
export async function loadTarget(target){
  if(/^https?:\/\//.test(target)){
    const res=await fetch(target,{redirect:'follow'}); if(!res.ok)throw new Error(`HTTP ${res.status} for ${target}`);
    const html=await res.text(); const origin=new URL(target).origin;
    const grab=async p=>{try{const r=await fetch(origin+p);return r.ok?await r.text():null;}catch{return null;}};
    return {html,url:target,robotsTxt:await grab('/robots.txt'),sitemap:await grab('/sitemap.xml'),llmsTxt:await grab('/llms.txt')};
  }
  const st=await stat(target); const dir=st.isDirectory()?target:dirname(target);
  const file=st.isDirectory()?join(target,'index.html'):target;
  const html=await readFile(file,'utf8');
  const grab=async n=>{try{return await readFile(join(dir,n),'utf8');}catch{return null;}};
  return {html,dir,file,robotsTxt:await grab('robots.txt'),sitemap:await grab('sitemap.xml'),llmsTxt:await grab('llms.txt')};
}
export async function listHtml(dir){
  const out=[]; for(const e of await readdir(dir,{withFileTypes:true})){
    if(e.isDirectory()&&!e.name.startsWith('.')&&e.name!=='node_modules')out.push(...await listHtml(join(dir,e.name)));
    else if(e.name.endsWith('.html'))out.push(join(dir,e.name));
  } return out;
}
export {basename};
