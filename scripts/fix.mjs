#!/usr/bin/env node
// Safe deterministic fixes for EVERY page of a site folder (or one file).
// Dry-run by default: shows a per-file diff plan, writes nothing. --write
// applies. Never overwrites existing robots.txt / sitemap.xml / llms.txt,
// never invents a meta description, og:image or alt text.
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, dirname, relative, basename } from 'node:path';
import { parseHtml, listHtml } from './lib/seo.mjs';
const args=process.argv.slice(2); const target=args.find((a,i)=>!a.startsWith('--')&&args[i-1]!=='--base');
const write=args.includes('--write'); const bi=args.indexOf('--base'); const base=bi>-1?args[bi+1].replace(/\/$/,''):null;
if(!target){console.error('Usage: node scripts/fix.mjs <file|dir> [--base https://example.com] [--write]');process.exit(2);}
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
  const insert=[];
  if(!p.viewport)insert.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  const url=pageUrl(file);
  if(!p.canonical&&url)insert.push(`<link rel="canonical" href="${url}">`);
  if(!p.ogTitle&&p.title)insert.push(`<meta property="og:title" content="${esc(p.title)}">`);
  if(!p.ogDescription&&p.description)insert.push(`<meta property="og:description" content="${esc(p.description)}">`);
  if(url&&!/property\s*=\s*["']og:url["']/i.test(html))insert.push(`<meta property="og:url" content="${url}">`);
  if(!p.ogType)insert.push('<meta property="og:type" content="website">');
  if(!p.twitterCard)insert.push('<meta name="twitter:card" content="summary_large_image">');
  if(insert.length&&/<\/head>/i.test(html)){
    html=html.replace(/<\/head>/i,'  '+insert.join('\n  ')+'\n</head>');
    added.push(...insert);
  }else if(insert.length)noteManual('no </head> found — add the missing head tags by hand',rel);
  if(!p.lang&&/<html\b[^>]*>/i.test(html)){
    html=html.replace(/<html\b/i,'<html lang="en"');
    added.push('<html lang="en"> (lang added)');
  }
  if(!p.description)noteManual('write a meta description (Mendserp will not invent one)',rel);
  if(!p.ogImage)noteManual('add og:image (needs a real image URL)',rel);
  if(p.imagesNoAlt>0)noteManual('add meaningful alt text to images without alt (Mendserp will not invent alt text)',rel);
  if(html!==before)changed.push({file,rel,html,added});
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
const planLines=[];
for(const c of changed){
  planLines.push(`${c.rel}:`);
  for(const line of c.added)planLines.push(`  - (missing before)\n  + ${line}`);
}
for(const n of Object.keys(newFiles))planLines.push(n==='suggested-schema.json'
  ?'Create suggested-schema.json (WebSite/Organization skeleton from your existing site name — review it, then add it to your page yourself; Mendserp never injects schema automatically)'
  :`Create ${n}:\n  - (file missing before)\n`+newFiles[n].trimEnd().split('\n').map(l=>'  + '+l).join('\n'));
const manualLines=[...manual.entries()].map(([msg,pages])=>
  `MANUAL: ${msg} — ${pages.length} page(s): ${pages.slice(0,5).join(', ')}${pages.length>5?', …':''}`);
if(!planLines.length&&!manualLines.length)console.log('Nothing to fix.');
else if(!write){
  console.log(`Dry run — nothing written. ${changed.length} of ${files.length} page(s) would change. Planned:\n`
    +planLines.join('\n')+(manualLines.length?'\n'+manualLines.join('\n'):'')
    +'\nRe-run with --write to apply.');
}else{
  for(const c of changed)await writeFile(c.file,c.html);
  for(const[n,c]of Object.entries(newFiles))await writeFile(join(dir,n),c);
  console.log(`Applied to ${changed.length} of ${files.length} page(s):\n`+planLines.join('\n'));
  if(manualLines.length)console.log(manualLines.join('\n'));
}
