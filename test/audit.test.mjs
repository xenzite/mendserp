import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTarget, auditHtml, renderReport } from '../scripts/lib/seo.mjs';
const run=promisify(execFile); const root=new URL('..',import.meta.url).pathname;

test('good site scores 100',async()=>{
  const d=await loadTarget(join(root,'test/fixtures/good-site'));
  assert.equal(auditHtml(d.html,d).score,100);
});
test('bad site scores low with top fixes',async()=>{
  const d=await loadTarget(join(root,'test/fixtures/bad-site'));
  const r=auditHtml(d.html,d); assert.ok(r.score<40,r.score);
  assert.ok(r.topFixes.some(c=>c.id==='meta-description'));
  assert.match(renderReport(r,'bad'),/Top fixes/);
});
test('fix dry-run writes nothing, --write improves score and is idempotent',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ranklume-'));
  await cp(join(root,'test/fixtures/bad-site'),dir,{recursive:true});
  const before=await readFile(join(dir,'index.html'),'utf8');
  const dry=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com']);
  assert.match(dry.stdout,/Dry run/); assert.equal(await readFile(join(dir,'index.html'),'utf8'),before);
  await assert.rejects(stat(join(dir,'robots.txt')));
  const scoreBefore=auditHtml(before,{}).score;
  await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  for(const f of ['robots.txt','sitemap.xml','llms.txt'])await stat(join(dir,f));
  const d=await loadTarget(dir); const after=auditHtml(d.html,d);
  assert.ok(after.score>scoreBefore,`${scoreBefore} -> ${after.score}`);
  assert.match(d.html,/rel="canonical"/); assert.match(d.html,/og:title/);
  const again=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  assert.doesNotMatch(again.stdout,/Create robots/);
});
test('audit CLI json',async()=>{
  const {stdout}=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--json']);
  assert.equal(JSON.parse(stdout).score,100);
});

import { auditSite, renderHtmlReport, headingSkips, brokenInternalLinks } from '../scripts/lib/seo.mjs';

test('new checks: heading order, image dimensions, lengths, canonical match',()=>{
  const html=`<html lang="en"><head><title>Short</title>
  <meta name="description" content="Too short.">
  <link rel="canonical" href="https://example.com/other"></head>
  <body><h1>Hi</h1><h3>Skip</h3><img src="a.jpg" alt="A"></body></html>`;
  const r=auditHtml(html,{url:'https://example.com/page'});
  const byId=id=>r.checks.find(c=>c.id===id);
  assert.equal(byId('title').status,'pass');
  assert.equal(byId('title-length').status,'fail');
  assert.equal(byId('meta-description-length').status,'fail');
  assert.equal(byId('heading-order').status,'fail');
  assert.equal(byId('image-dimensions').status,'fail');
  assert.equal(byId('canonical-match').status,'fail');
  assert.deepEqual(headingSkips([1,2,3,2]),[]);
  assert.deepEqual(headingSkips([1,3]),['h1 -> h3']);
});

test('broken internal links resolve relative, root and directory links',()=>{
  const files=new Set(['index.html','about.html','blog/index.html','style.css']);
  assert.deepEqual(brokenInternalLinks(['about.html','/blog/','missing.html','https://x.com/','#top','mailto:a@b.c'],'index.html',files),['missing.html']);
  assert.deepEqual(brokenInternalLinks(['../about.html'],'blog/index.html',files),[]);
});

test('multi-page audit: per-page + site score, duplicates, broken links',async()=>{
  const r=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  assert.equal(r.site,true); assert.equal(r.pageCount,2);
  assert.ok(r.pages.every(p=>typeof p.score==='number'));
  assert.equal(r.duplicateTitles.length,1);
  assert.equal(r.duplicateDescriptions.length,1);
  assert.deepEqual(r.brokenLinks,[{page:'index.html',href:'missing.html'}]);
  assert.ok(r.score<80,r.score);
  assert.match(renderReport(r,'multi'),/Site score/);
  const home=r.pages.find(p=>p.path==='index.html');
  assert.equal(home.checks.find(c=>c.id==='canonical-match').status,'fail');
  assert.equal(home.checks.find(c=>c.id==='heading-order').status,'fail');
});

test('multi-page audit caps at 100 pages',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ranklume-cap-'));
  const {writeFile}=await import('node:fs/promises');
  for(let i=0;i<105;i++)await writeFile(join(dir,`p${i}.html`),`<html lang="en"><head><title>Page number ${i} title</title></head><body><h1>Page ${i}</h1></body></html>`);
  const r=await auditSite(dir);
  assert.equal(r.pageCount,100); assert.equal(r.totalPages,105); assert.equal(r.capped,true);
});

test('HTML report is self-contained and escaped',async()=>{
  const r=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  const html=renderHtmlReport(r,'<script>alert(1)</script>');
  assert.match(html,/<!doctype html>/i);
  assert.match(html,/<style>/);
  assert.doesNotMatch(html,/<script>alert/);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/Top fixes/);
});

test('audit CLI: folder is multi-page, --html writes report',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ranklume-html-'));
  const htmlPath=join(dir,'report.html');
  const {stdout}=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/multi-site'),'--base','https://example.com','--html',htmlPath,'--json']);
  const parsed=JSON.parse(stdout);
  assert.equal(parsed.site,true); assert.equal(parsed.pageCount,2);
  assert.match(await readFile(htmlPath,'utf8'),/Ranklume SEO report/);
});

test('fix writes suggested-schema.json only, never injects schema or alt',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ranklume-schema-'));
  await cp(join(root,'test/fixtures/bad-site'),dir,{recursive:true});
  await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  const schema=JSON.parse(await readFile(join(dir,'suggested-schema.json'),'utf8'));
  assert.deepEqual(schema['@graph'].map(x=>x['@type']),['WebSite','Organization']);
  assert.equal(schema['@graph'][0].name,'Demo Bakery');
  assert.equal(schema['@graph'][0].url,'https://example.com/');
  const html=await readFile(join(dir,'index.html'),'utf8');
  assert.doesNotMatch(html,/application\/ld\+json/);
  assert.doesNotMatch(html,/alt=/);
  const again=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  assert.doesNotMatch(again.stdout,/suggested-schema/);
});

test('top fixes explain why, impact, effort + next 3 steps',async()=>{
  const r=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  for(const f of r.topFixes){
    assert.ok(f.why&&f.why.length>20,f.id);
    assert.ok(['high','medium','low'].includes(f.impact),f.id);
    assert.ok(['auto','manual'].includes(f.effort),f.id);
  }
  const md=renderReport(r,'multi');
  assert.match(md,/Why it matters:/); assert.match(md,/Impact: \*\*high\*\*/);
  assert.match(md,/Effort: \*\*(auto|manual)/); assert.match(md,/## Your next 3 steps/);
  const html=renderHtmlReport(r,'multi');
  assert.match(html,/Why it matters:/); assert.match(html,/Your next 3 steps/);
  const good=auditHtml('<html lang="en"><head><title>A perfectly fine page title</title></head><body><h1>Hi</h1></body></html>',{});
  assert.match(renderReport(good,'x'),/Your next 3 steps/);
});
