#!/usr/bin/env node
// Safe deterministic fixes for EVERY page of a site folder (or one file).
// Dry-run by default: shows a per-file diff plan, writes nothing. --write
// applies. Never overwrites existing robots.txt / sitemap.xml / llms.txt,
// never invents a meta description, og:image or alt text.
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { join, dirname, relative, basename, resolve } from 'node:path';
import { parseHtml, listHtml } from './lib/seo.mjs';
import { parseImageSize, buildLinkGraph, frameworkFixPlan, parseRedirectCsv } from './lib/intel.mjs';
import { loadPages, detectForDir, FRAMEWORKS } from './lib/load-pages.mjs';
import { classifyFix, fixSafetyLabel } from './lib/fix-safety.mjs';
const args=process.argv.slice(2);
const VALUE_FLAGS=['--base','--framework','--redirects'];
const flagVal=name=>{const i=args.indexOf(name);return i>-1?args[i+1]:null;};
const target=args.find((a,i)=>!a.startsWith('--')&&!VALUE_FLAGS.includes(args[i-1]));
const write=args.includes('--write'); const safeOnly=args.includes('--safe-only'); const bi=args.indexOf('--base'); const base=bi>-1?args[bi+1].replace(/\/$/,''):null;
if(!target){console.error('Usage: node scripts/fix.mjs <file|dir> [--base https://example.com] [--framework next|astro|wordpress|shopify|hugo|static] [--redirects pairs.csv] [--safe-only] [--write]');process.exit(2);}
const forcedFramework=flagVal('--framework');
if(forcedFramework&&!FRAMEWORKS.includes(forcedFramework)){console.error(`--framework must be next|astro|wordpress|shopify|hugo|static, got: ${forcedFramework}`);process.exit(2);}
const st=await stat(target); const dir=st.isDirectory()?target:dirname(target);
const files=st.isDirectory()?await listHtml(dir):[target];
if(!files.length){console.error(`No .html pages found in ${target}`);process.exit(2);}
const esc=s=>String(s).replace(/"/g,'&quot;');
// The public URL of a page file: index.html -> its folder, other pages keep
// their file name. Used for per-page canonical + og:url.
const pageUrl=file=>{
  if(!base)return null;
  let r=st.isDirectory()?relative(dir,file).replace(/\\/g,'/'):basename(file);
  r=r==='index.html'?'':r.replace(/index\.html$/,'');
  return `${base}/${r}`;
};
const changed=[]; const manual=new Map();
const noteManual=(msg,page)=>{const cur=manual.get(msg)||[];cur.push(page);manual.set(msg,cur);};
let home=null;
for(const file of files){
  const rel=st.isDirectory()?relative(dir,file).replace(/\\/g,'/'):basename(file);
  const before=await readFile(file,'utf8');
  let html=before; const p=parseHtml(html); const added=[];
  if(rel==='index.html'||!home)home={p,rel};
  const inserts=[]; // {kind, tag} — classified by reversibility/blast radius
  if(!p.viewport)inserts.push({kind:'viewport',tag:'<meta name="viewport" content="width=device-width, initial-scale=1">'});
  const url=pageUrl(file);
  if(!p.canonical&&url)inserts.push({kind:'canonical',tag:`<link rel="canonical" href="${url}">`});
  if(!p.ogTitle&&p.title)inserts.push({kind:'og-title',tag:`<meta property="og:title" content="${esc(p.title)}">`});
  if(!p.ogDescription&&p.description)inserts.push({kind:'og-description',tag:`<meta property="og:description" content="${esc(p.description)}">`});
  if(url&&!/property\s*=\s*["']og:url["']/i.test(html))inserts.push({kind:'og-url',tag:`<meta property="og:url" content="${url}">`});
  if(!p.ogType)inserts.push({kind:'og-type',tag:'<meta property="og:type" content="website">'});
  if(!p.twitterCard)inserts.push({kind:'twitter-card',tag:'<meta name="twitter:card" content="summary_large_image">'});
  let htmlSafe=html;
  if(inserts.length&&/<\/head>/i.test(html)){
    html=html.replace(/<\/head>/i,'  '+inserts.map(i=>i.tag).join('\n  ')+'\n</head>');
    const safeTags=inserts.filter(i=>classifyFix(i.kind).tier==='safe').map(i=>i.tag);
    if(safeTags.length)htmlSafe=htmlSafe.replace(/<\/head>/i,'  '+safeTags.join('\n  ')+'\n</head>');
    added.push(...inserts.map(i=>`${fixSafetyLabel(i.kind)} ${i.tag}`));
  }else if(inserts.length)noteManual('no </head> found — add the missing head tags by hand',rel);
  if(!p.lang&&/<html\b[^>]*>/i.test(html)){
    html=html.replace(/<html\b/i,'<html lang="en"');
    htmlSafe=htmlSafe.replace(/<html\b/i,'<html lang="en"');
    added.push(`${fixSafetyLabel('lang')} <html lang="en"> (lang added)`);
  }
  if(!p.description)noteManual('write a meta description (Mendserp will not invent one)',rel);
  if(!p.ogImage)noteManual('add og:image (needs a real image URL)',rel);
  if(p.imagesNoAlt>0)noteManual('add meaningful alt text to images without alt (Mendserp will not invent alt text)',rel);
  // Image dimensions measured from the local file header (PNG/JPEG/GIF/
  // WebP/SVG) — deterministic, so safe to apply. Remote/missing images
  // stay MANUAL; Mendserp never guesses a size.
  for(const m of [...html.matchAll(/<img\b[^>]*>/gi)]){
    const tag=m[0];
    const src=(tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)||[])[1];
    if(!src||/^(https?:)?\/\//i.test(src)||src.startsWith('data:'))continue;
    const hasW=/\bwidth\s*=/i.test(tag),hasH=/\bheight\s*=/i.test(tag);
    if(hasW&&hasH)continue;
    const imgPath=src.startsWith('/')?join(dir,src.slice(1).split(/[?#]/)[0])
      :resolve(dirname(file),src.split(/[?#]/)[0]);
    let intrinsic=null;
    try{intrinsic=parseImageSize((await readFile(imgPath)).subarray(0,65536));}catch{}
    if(!intrinsic)continue;
    const attrs=(hasW?'':` width="${intrinsic.width}"`)+(hasH?'':` height="${intrinsic.height}"`);
    const newTag=tag.replace(/\s*\/?>$/,attrs+'>');
    html=html.replace(tag,newTag); htmlSafe=htmlSafe.replace(tag,newTag);
    added.push(`${fixSafetyLabel('image-dimensions')} <img src="${src}"${attrs}> (dimensions measured from local file)`);
  }
  if(html!==before)changed.push({file,rel,html,htmlSafe,before,added});
}
const exists=async n=>{try{await stat(join(dir,n));return true;}catch{return false;}};
const newFiles={};
if(!await exists('robots.txt'))newFiles['robots.txt']='User-agent: *\nAllow: /\n'+(base?`\nSitemap: ${base}/sitemap.xml\n`:'');
if(base&&!await exists('sitemap.xml')){
  const urls=files.map(f=>`  <url><loc>${pageUrl(f)}</loc></url>`);
  newFiles['sitemap.xml']=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
const hp=home.p;
if(!await exists('llms.txt'))newFiles['llms.txt']=`# ${hp.title||'Website'}\n\n> ${hp.description||'Add a one-line summary of this site.'}\n\n## Pages\n${base?files.map(f=>`- [${pageUrl(f)}](${pageUrl(f)})`).join('\n'):'- Home'}\n`;
// Suggested JSON-LD skeleton from existing site name + base URL only.
// Written to a separate file for review — never injected into any page.
const siteName=hp.ogSiteName||hp.title;
if(!hp.schemaValid&&base&&siteName&&!await exists('suggested-schema.json')){
  const schema={'@context':'https://schema.org','@graph':[
    {'@type':'WebSite',name:siteName,url:`${base}/`},
    {'@type':'Organization',name:siteName,url:`${base}/`}]};
  newFiles['suggested-schema.json']=JSON.stringify(schema,null,2)+'\n';
}
if(!hp.schemaValid&&!(base&&siteName))noteManual('add Schema.org JSON-LD (needs your site name and --base URL for a suggested skeleton)',home.rel);
// Framework-aware plan (--framework / --redirects): suggested files under
// mendserp-fixes/ for review — Next metadata, Astro props, WordPress
// Yoast/Rank Math field map, Shopify Liquid, Hugo front matter, redirect
// maps, internal-link suggestions, schema skeleton. Never auto-merged,
// never overwrites an existing file.
if(forcedFramework||flagVal('--redirects')){
  const {pages:ipages}=await loadPages(dir,{base});
  const framework=await detectForDir(dir,ipages,forcedFramework);
  const redirects=flagVal('--redirects')?parseRedirectCsv(await readFile(flagVal('--redirects'),'utf8')):[];
  const plan=frameworkFixPlan(ipages,{framework,base,redirects,graph:buildLinkGraph(ipages)});
  for(const f of plan.files){
    if(await exists(f.path))noteManual(`planned file ${f.path} already exists — not overwritten`,f.path);
    else newFiles[f.path]=f.content;
  }
  for(const i of plan.issues)noteManual(i.problem,i.page);
  console.error(`Framework plan: ${framework} — ${plan.files.length} suggested file(s), ${plan.suggestions.length} internal-link suggestion(s), ${redirects.length} redirect(s). Review under mendserp-fixes/; nothing is merged into your app.`);
}
const planLines=[];
for(const c of changed){
  planLines.push(`${c.rel}:`);
  for(const line of c.added)planLines.push(`  - (missing before)\n  + ${line}`);
}
const stagedFiles=Object.keys(newFiles); // every new site file is staged: human approval required
for(const n of stagedFiles)planLines.push(n==='suggested-schema.json'
  ?`${fixSafetyLabel('suggested-schema.json')} Create suggested-schema.json (WebSite/Organization skeleton from your existing site name — review it, then add it to your page yourself; Mendserp never injects schema automatically)`
  :`${fixSafetyLabel(n.startsWith('mendserp-fixes/')?'framework':n)} Create ${n}:\n  - (file missing before)\n`+newFiles[n].trimEnd().split('\n').map(l=>'  + '+l).join('\n'));
const manualLines=[...manual.entries()].map(([msg,pages])=>
  `MANUAL: ${msg} — ${pages.length} page(s): ${pages.slice(0,5).join(', ')}${pages.length>5?', …':''}`);
const safetyNote='Fix safety is classified by reversibility and blast radius, not confidence: [safe] fixes are reversible metadata; [staged] fixes (canonical, og:url, robots.txt, sitemap.xml, llms.txt, schema, framework/redirect files) need human approval — a wrong one is only technically reversible, nobody notices in time. Approval is a decision, not a rubber stamp: read the staged diff before approving.';
if(!planLines.length&&!manualLines.length)console.log('Nothing to fix.');
else if(!write){
  console.log(`Dry run — nothing written. ${changed.length} of ${files.length} page(s) would change. Planned:\n`
    +planLines.join('\n')+(manualLines.length?'\n'+manualLines.join('\n'):'')
    +'\n'+safetyNote
    +'\nRe-run with --safe-only --write to apply only [safe] fixes, or --write to apply everything including [staged] fixes you have approved.');
}else if(safeOnly){
  let applied=0;
  for(const c of changed){if(c.htmlSafe!==c.before){await writeFile(c.file,c.htmlSafe);applied++;}}
  console.log(`Safe-only: applied [safe] fixes to ${applied} of ${files.length} page(s). [staged] fixes were NOT written — they need human approval:\n`+planLines.join('\n'));
  if(manualLines.length)console.log(manualLines.join('\n'));
  console.log(safetyNote+'\nRe-run with --write (without --safe-only) only after approving the staged diff.');
}else{
  for(const c of changed)await writeFile(c.file,c.html);
  for(const[n,c]of Object.entries(newFiles)){await mkdir(dirname(join(dir,n)),{recursive:true});await writeFile(join(dir,n),c,{flag:'wx'});}
  console.log(`Applied to ${changed.length} of ${files.length} page(s):\n`+planLines.join('\n'));
  if(manualLines.length)console.log(manualLines.join('\n'));
}
