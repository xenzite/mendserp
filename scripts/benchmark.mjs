#!/usr/bin/env node
// Ranklume benchmark — how fast is the audit, really?
// Measures fixture audits in-process (no network), so numbers reflect parsing +
// checks + report rendering, not your internet connection.
// Usage: node scripts/benchmark.mjs [--iterations 2000]
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditHtml, auditSite, renderReport, renderHtmlReport } from './lib/seo.mjs';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const i=args.indexOf('--iterations');
const iterations=i>-1?Math.max(10,+args[i+1]||2000):2000;

const bench=(label,pages,fn)=>{
  fn(); // warm up JIT + caches
  const start=performance.now();
  for(let n=0;n<iterations;n++)fn();
  const ms=performance.now()-start;
  const perSec=Math.round(pages*iterations/(ms/1000));
  console.log(`${label.padEnd(38)} ${String(perSec).padStart(8)} pages/sec  (${(ms/iterations).toFixed(2)} ms/run, ${iterations} runs)`);
  return perSec;
};
const benchAsync=async(label,pages,fn)=>{
  await fn();
  const runs=Math.max(10,Math.round(iterations/20));
  const start=performance.now();
  for(let n=0;n<runs;n++)await fn();
  const ms=performance.now()-start;
  const perSec=Math.round(pages*runs/(ms/1000));
  console.log(`${label.padEnd(38)} ${String(perSec).padStart(8)} pages/sec  (${(ms/runs).toFixed(2)} ms/run, ${runs} runs)`);
  return perSec;
};

const good=await readFile(join(root,'test/fixtures/good-site/index.html'),'utf8');
const bad=await readFile(join(root,'test/fixtures/bad-site/index.html'),'utf8');
const kb=n=>`${(Buffer.byteLength(n)/1024).toFixed(1)} KB`;

console.log(`Ranklume benchmark — Node ${process.version}, zero dependencies, no network`);
console.log(`Fixtures: good-site/index.html (${kb(good)}), bad-site/index.html (${kb(bad)}), multi-site (2 pages)\n`);

bench('auditHtml good fixture',1,()=>auditHtml(good,{url:'https://example.com/'}));
bench('auditHtml bad fixture',1,()=>auditHtml(bad,{}));
const result=auditHtml(good,{url:'https://example.com/'});
bench('renderReport (Markdown)',1,()=>renderReport(result,'https://example.com/'));
bench('renderHtmlReport',1,()=>renderHtmlReport(result,'https://example.com/'));
await benchAsync('auditSite multi-site folder (2 pages)',2,
  ()=>auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'}));

console.log('\nLive-site audits are network-bound: --crawl fetches sitemap pages in parallel');
console.log('(default 8 at a time, --concurrency to change) and caches robots/sitemap/llms.');
