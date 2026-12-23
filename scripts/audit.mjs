#!/usr/bin/env node
import { writeFile, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { loadTarget, auditHtml, auditSite, auditRemoteSite, renderReport, renderHtmlReport, renderCsvReport, escapeHtml, cleanJsonReport, evaluateGate } from './lib/seo.mjs';
import { renderWithChrome, diffRendered, renderDiffMarkdown, renderDiffHtml } from './lib/render.mjs';
const args=process.argv.slice(2);
const flagVal=name=>{const i=args.indexOf(name);return i>-1?args[i+1]:null;};
const VALUE_FLAGS=['--out','--lang','--html','--base','--concurrency','--csv','--chrome','--render-timeout','--baseline','--fail-under'];
const target=args.find((a,i)=>!a.startsWith('--')&&!VALUE_FLAGS.includes(args[i-1]));
if(!target){console.error('Usage: node scripts/audit.mjs <url|file|dir> [--crawl] [--render] [--chrome /path/to/chrome] [--concurrency 8] [--json] [--ci [--baseline baseline.json] [--fail-under 80]] [--out report.md] [--html report.html] [--csv report.csv] [--base https://example.com] [--lang bn]');process.exit(2);}
// CI gate: --ci prints only clean, stable JSON (schemaVersion 1) to stdout
// and exits 1 when the gate fails — a regression vs --baseline, a score
// below --fail-under, or (with neither given) any critical check failing.
// --baseline/--fail-under also work without --ci (human report, same exit).
const ci=args.includes('--ci');
const baselinePath=flagVal('--baseline');
const failUnderRaw=flagVal('--fail-under');
const failUnder=failUnderRaw==null?null:Number(failUnderRaw);
if(failUnderRaw!=null&&(!Number.isFinite(failUnder)||failUnder<0||failUnder>100)){
  console.error(`--fail-under needs a number from 0 to 100, got: ${failUnderRaw}`);process.exit(2);}
const base=flagVal('--base');
let result, servedHtml=null, renderTarget=target;
if(/^https?:\/\//.test(target)&&args.includes('--crawl')){
  // Whole live site via sitemap.xml, pages fetched in parallel.
  result=await auditRemoteSite(target,{concurrency:Math.max(1,+flagVal('--concurrency')||8)});
}else if(!/^https?:\/\//.test(target)&&(await stat(target)).isDirectory()){
  result=await auditSite(target,{base});
  renderTarget=join(target,'index.html');
}else{
  const data=await loadTarget(target);
  servedHtml=data.html;
  result=auditHtml(data.html,{...data,url:data.url||(base?base.replace(/\/$/,'')+'/':null),target,base,fixTarget:data.dir||null});
}
// Optional headless rendering diff. Core audit above always grades the
// served HTML; --render only adds a served-vs-rendered comparison, using a
// system Chrome/Chromium if one exists. Nothing is downloaded.
if(args.includes('--render')){
  if(servedHtml==null){try{servedHtml=(await loadTarget(target)).html;}catch{servedHtml='';}}
  const rendered=await renderWithChrome(renderTarget,{chromePath:flagVal('--chrome'),timeoutMs:Math.max(5000,+flagVal('--render-timeout')||30000)});
  result.renderDiff=rendered.available?{...diffRendered(servedHtml,rendered.html),url:rendered.url,chrome:rendered.chrome}:rendered;
  if(!result.renderDiff.available)console.error(`--render skipped: ${result.renderDiff.error||'no Chrome/Chromium found'}\n${result.renderDiff.instructions||''}`);
}
const htmlOut=flagVal('--html');
const csvOut=flagVal('--csv');
if(csvOut)await writeFile(csvOut,renderCsvReport(result,target));
if(htmlOut){
  let html=renderHtmlReport(result,target);
  if(result.renderDiff)html=html.replace('</main>',`<div class="card">${renderDiffHtml(result.renderDiff,escapeHtml)}</div></main>`);
  await writeFile(htmlOut,html);
}
let gate=null;
if(ci||baselinePath||failUnder!=null){
  let baseline=null;
  if(baselinePath){
    try{baseline=JSON.parse(await readFile(baselinePath,'utf8'));}
    catch(e){console.error(`--baseline: cannot read ${baselinePath} (${e.message}). Create one with: node scripts/audit.mjs <target> --ci > baseline.json`);process.exit(2);}
  }
  gate=evaluateGate(result,target,{failUnder,baseline,
    failOnCritical:ci&&!baselinePath&&failUnder==null});
}
if(ci){
  console.log(JSON.stringify(cleanJsonReport(result,target,gate),null,2));
}else if(args.includes('--json')){
  console.log(JSON.stringify({target,...result},null,2));
}else{
  let report=renderReport(result,target,flagVal('--lang')||'en');
  if(result.renderDiff)report+=`\n${renderDiffMarkdown(result.renderDiff)}`;
  const out=flagVal('--out');
  if(out){await writeFile(out,report);console.log(`Score ${result.score}/100 — report written to ${out}${htmlOut?`, HTML report written to ${htmlOut}`:''}`);}
  else{console.log(report);if(htmlOut)console.log(`HTML report written to ${htmlOut}`);}
}
if(gate&&!gate.ok){
  // Reasons go to stderr so --ci stdout stays parseable JSON.
  for(const r of gate.reasons)console.error(`CI gate failed: ${r}`);
  process.exitCode=1;
}
