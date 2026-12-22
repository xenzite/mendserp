#!/usr/bin/env node
// Safe deterministic fixes. Dry-run by default; --write applies. Never overwrites
// existing robots.txt / sitemap.xml / llms.txt, never invents a meta description.
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { parseHtml, listHtml } from './lib/seo.mjs';
const args=process.argv.slice(2); const target=args.find((a,i)=>!a.startsWith('--')&&args[i-1]!=='--base');
const write=args.includes('--write'); const bi=args.indexOf('--base'); const base=bi>-1?args[bi+1].replace(/\/$/,''):null;
if(!target){console.error('Usage: node scripts/fix.mjs <file|dir> [--base https://example.com] [--write]');process.exit(2);}
const st=await stat(target); const dir=st.isDirectory()?target:dirname(target);
const file=st.isDirectory()?join(target,'index.html'):target;
let html=await readFile(file,'utf8'); const p=parseHtml(html); const plan=[]; const esc=s=>s.replace(/"/g,'&quot;');
const insert=[];
if(!p.viewport)insert.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
if(!p.canonical&&base)insert.push(`<link rel="canonical" href="${base}/">`);
if(!p.ogTitle&&p.title)insert.push(`<meta property="og:title" content="${esc(p.title)}">`);
if(!p.ogDescription&&p.description)insert.push(`<meta property="og:description" content="${esc(p.description)}">`);
if(!p.ogType)insert.push('<meta property="og:type" content="website">');
if(!p.twitterCard)insert.push('<meta name="twitter:card" content="summary_large_image">');
if(insert.length){plan.push(`Add to <head>: ${insert.join(' ')}`);html=html.replace(/<\/head>/i,'  '+insert.join('\n  ')+'\n</head>');}
if(!p.lang&&/<html\b[^>]*>/i.test(html)){plan.push('Add lang="en" to <html>');html=html.replace(/<html\b/i,'<html lang="en"');}
const exists=async n=>{try{await stat(join(dir,n));return true;}catch{return false;}};
const newFiles={};
if(!await exists('robots.txt'))newFiles['robots.txt']='User-agent: *\nAllow: /\n'+(base?`\nSitemap: ${base}/sitemap.xml\n`:'');
if(base&&!await exists('sitemap.xml')){
  const pages=await listHtml(dir);
  const urls=pages.map(f=>{let r=relative(dir,f).replace(/\\/g,'/');r=r==='index.html'?'':r.replace(/index\.html$/,'');return `  <url><loc>${base}/${r}</loc></url>`;});
  newFiles['sitemap.xml']=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
if(!await exists('llms.txt'))newFiles['llms.txt']=`# ${p.title||'Website'}\n\n> ${p.description||'Add a one-line summary of this site.'}\n\n## Pages\n${base?`- [Home](${base}/)`:'- Home'}\n`;
// Suggested JSON-LD skeleton from existing site name + base URL only.
// Written to a separate file for review — never injected into the page.
const siteName=p.ogSiteName||p.title;
if(!p.schemaValid&&base&&siteName&&!await exists('suggested-schema.json')){
  const schema={'@context':'https://schema.org','@graph':[
    {'@type':'WebSite',name:siteName,url:`${base}/`},
    {'@type':'Organization',name:siteName,url:`${base}/`}]};
  newFiles['suggested-schema.json']=JSON.stringify(schema,null,2)+'\n';
}
for(const n of Object.keys(newFiles))plan.push(n==='suggested-schema.json'
  ?'Create suggested-schema.json (WebSite/Organization skeleton from your existing site name — review it, then add it to your page yourself; Ranklume never injects schema automatically)'
  :`Create ${n}`);
if(!p.schemaValid&&!(base&&siteName))plan.push('MANUAL: add Schema.org JSON-LD (needs your site name and --base URL for a suggested skeleton)');
if(p.imagesNoAlt>0)plan.push(`MANUAL: add meaningful alt text to ${p.imagesNoAlt} image(s) (Ranklume will not invent alt text)`);
if(!p.description)plan.push('MANUAL: write a meta description (Ranklume will not invent one)');
if(!p.ogImage)plan.push('MANUAL: add og:image (needs a real image URL)');
if(!plan.length)console.log('Nothing to fix.');
else if(!write){console.log('Dry run — nothing written. Planned:\n'+plan.map(x=>'- '+x).join('\n')+'\nRe-run with --write to apply.');}
else{await writeFile(file,html);for(const[n,c]of Object.entries(newFiles))await writeFile(join(dir,n),c);
  console.log('Applied:\n'+plan.filter(x=>!x.startsWith('MANUAL')).map(x=>'- '+x).join('\n'));
  const manual=plan.filter(x=>x.startsWith('MANUAL'));if(manual.length)console.log(manual.join('\n'));}
