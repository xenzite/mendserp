#!/usr/bin/env node
import { writeFile, stat } from 'node:fs/promises';
import { loadTarget, auditHtml, auditSite, auditRemoteSite, renderReport, renderHtmlReport, renderCsvReport } from './lib/seo.mjs';
const args=process.argv.slice(2);
const flagVal=name=>{const i=args.indexOf(name);return i>-1?args[i+1]:null;};
const VALUE_FLAGS=['--out','--lang','--html','--base','--concurrency','--csv'];
const target=args.find((a,i)=>!a.startsWith('--')&&!VALUE_FLAGS.includes(args[i-1]));
if(!target){console.error('Usage: node scripts/audit.mjs <url|file|dir> [--crawl] [--concurrency 8] [--json] [--out report.md] [--html report.html] [--csv report.csv] [--base https://example.com] [--lang bn]');process.exit(2);}
const base=flagVal('--base');
let result;
if(/^https?:\/\//.test(target)&&args.includes('--crawl')){
  // Whole live site via sitemap.xml, pages fetched in parallel.
  result=await auditRemoteSite(target,{concurrency:Math.max(1,+flagVal('--concurrency')||8)});
}else if(!/^https?:\/\//.test(target)&&(await stat(target)).isDirectory()){
  result=await auditSite(target,{base});
}else{
  const data=await loadTarget(target);
  result=auditHtml(data.html,{...data,url:data.url||(base?base.replace(/\/$/,'')+'/':null),target,base,fixTarget:data.dir||null});
}
const htmlOut=flagVal('--html');
const csvOut=flagVal('--csv');
if(csvOut)await writeFile(csvOut,renderCsvReport(result,target));
if(htmlOut)await writeFile(htmlOut,renderHtmlReport(result,target));
if(args.includes('--json')){
  console.log(JSON.stringify({target,...result},null,2));
}else{
  const report=renderReport(result,target,flagVal('--lang')||'en');
  const out=flagVal('--out');
  if(out){await writeFile(out,report);console.log(`Score ${result.score}/100 — report written to ${out}${htmlOut?`, HTML report written to ${htmlOut}`:''}`);}
  else{console.log(report);if(htmlOut)console.log(`HTML report written to ${htmlOut}`);}
}
