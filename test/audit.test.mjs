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
  const r=auditHtml(d.html,d); assert.ok(r.score<45,r.score); // v2.3.0: denominator grew with Phase C checks
  assert.ok(r.topFixes.some(c=>c.id==='meta-description'));
  assert.match(renderReport(r,'bad'),/Top fixes/);
});
test('fix dry-run writes nothing, --write improves score and is idempotent',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mendserp-'));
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
  const dir=await mkdtemp(join(tmpdir(),'mendserp-cap-'));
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
  const dir=await mkdtemp(join(tmpdir(),'mendserp-html-'));
  const htmlPath=join(dir,'report.html');
  const {stdout}=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/multi-site'),'--base','https://example.com','--html',htmlPath,'--json']);
  const parsed=JSON.parse(stdout);
  assert.equal(parsed.site,true); assert.equal(parsed.pageCount,2);
  assert.match(await readFile(htmlPath,'utf8'),/Mendserp SEO report/);
});

test('fix writes suggested-schema.json only, never injects schema or alt',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mendserp-schema-'));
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
  assert.match(md,/Why:/); assert.match(md,/Impact: \*\*high\*\*/);
  assert.match(md,/Effort: \*\*(auto|manual)/); assert.match(md,/## Your next 3 steps/);
  const html=renderHtmlReport(r,'multi');
  assert.match(html,/Why:/); assert.match(html,/Your next 3 steps/);
  const good=auditHtml('<html lang="en"><head><title>A perfectly fine page title</title></head><body><h1>Hi</h1></body></html>',{});
  assert.match(renderReport(good,'x'),/Your next 3 steps/);
});

import { blockedCrawlers, validHreflang, rankingReadiness, engineReadiness } from '../scripts/lib/seo.mjs';

test('v0.3 checks: weight, blocking, hreflang, favicon sizes, schema types, words, links',()=>{
  const words=Array(320).fill('bread').join(' ');
  const html=`<html lang="en"><head><title>A perfectly fine page title</title>
  <script src="/app.js"></script><script src="/ok.js" defer></script>
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":"Organization"}]}</script>
  <link rel="icon" href="/favicon.ico">
  <link rel="alternate" hreflang="en-us" href="https://example.com/">
  <link rel="alternate" hreflang="english!" href="https://example.com/bad">
  </head><body><h1>Hi</h1><p>${words}</p><a href="/about">About</a> <a href="https://www.w3.org/">W3C</a></body></html>`;
  const r=auditHtml(html,{url:'https://example.com/'});
  const byId=id=>r.checks.find(c=>c.id===id);
  assert.equal(byId('page-weight').status,'pass'); assert.match(byId('page-weight').detail,/KB HTML/);
  assert.equal(byId('render-blocking').status,'fail'); assert.match(byId('render-blocking').detail,/1 render-blocking/);
  assert.equal(byId('hreflang').status,'fail');
  assert.equal(byId('favicon-sizes').status,'fail');
  assert.equal(byId('schema-types').status,'pass'); assert.match(byId('schema-types').detail,/WebSite, Organization/);
  assert.equal(byId('word-count').status,'pass');
  assert.equal(byId('internal-links').status,'pass'); assert.match(byId('internal-links').detail,/1 internal \/ 1 external/);
  assert.equal(byId('external-links').status,'pass');
  const thin=auditHtml('<html><body><h1>Hi</h1><p>Too thin.</p></body></html>',{});
  assert.equal(thin.checks.find(c=>c.id==='word-count').status,'fail');
  assert.equal(thin.checks.find(c=>c.id==='internal-links').status,'fail');
  assert.equal(validHreflang('x-default'),true); assert.equal(validHreflang('zh-cn'),true); assert.equal(validHreflang('english!'),false);
});

test('robots.txt crawler blocking: search fail, AI choice noted',()=>{
  assert.deepEqual(blockedCrawlers('User-agent: *\nAllow: /\n'),{search:[],ai:[],all:[]});
  const b=blockedCrawlers('User-agent: Googlebot\nDisallow: /\n\nUser-agent: GPTBot\nUser-agent: PerplexityBot\nDisallow: /\n\nUser-agent: Bingbot\nDisallow: /admin/\n');
  assert.deepEqual(b.search,['googlebot']); assert.deepEqual(b.ai,['gptbot','perplexitybot']);
  const r=auditHtml('<html><body><h1>x</h1></body></html>',{robotsTxt:'User-agent: *\nDisallow: /\n'});
  assert.equal(r.checks.find(c=>c.id==='robots-crawlers').status,'fail');
  const aiOnly=auditHtml('<html><body><h1>x</h1></body></html>',{robotsTxt:'User-agent: CCBot\nDisallow: /\n'});
  const c=aiOnly.checks.find(x=>x.id==='robots-crawlers');
  assert.equal(c.status,'pass'); assert.match(c.detail,/AI crawlers blocked by your choice: ccbot/);
});

test('ranking readiness + per-engine readiness in reports',async()=>{
  const r=await auditSite(join(root,'test/fixtures/good-site'),{base:'https://example.com'});
  assert.deepEqual(Object.keys(r.readiness),['Technical','Content','Authority','AI-search']);
  assert.ok(Object.values(r.readiness).every(v=>v===100),JSON.stringify(r.readiness));
  assert.match(Object.keys(r.engines).join(' '),/Google/);
  assert.match(Object.keys(r.engines).join(' '),/Bing family.*Yahoo, DuckDuckGo, Ecosia/);
  assert.match(Object.keys(r.engines).join(' '),/Yandex/);
  assert.match(Object.keys(r.engines).join(' '),/Baidu/);
  assert.match(Object.keys(r.engines).join(' '),/AI answers.*ChatGPT, Perplexity, Gemini, Copilot/);
  const md=renderReport(r,'good');
  assert.match(md,/## Ranking readiness/); assert.match(md,/Per-engine readiness/);
  assert.match(md,/no score guarantees a top position/i);
  const html=renderHtmlReport(r,'good');
  assert.match(html,/Ranking readiness/); assert.match(html,/Per-engine readiness/);
  const bad=auditHtml('<html><body><h1>x</h1></body></html>',{});
  assert.ok(rankingReadiness(bad.checks).Content<100);
  assert.ok(engineReadiness(bad.checks).Google<100);
});

import { mapLimit, fetchTextCached, clearFetchCache, parseSitemapUrls, auditRemoteSite } from '../scripts/lib/seo.mjs';

test('mapLimit preserves order and respects concurrency',async()=>{
  let active=0,maxActive=0;
  const out=await mapLimit([30,10,20,5,15],2,async ms=>{
    active++;maxActive=Math.max(maxActive,active);
    await new Promise(r=>setTimeout(r,ms));active--;return ms*2;
  });
  assert.deepEqual(out,[60,20,40,10,30]);
  assert.ok(maxActive<=2,`maxActive ${maxActive}`);
});

test('fetch cache: robots/sitemap fetched once per process',async()=>{
  clearFetchCache();
  let calls=0;
  const fetchImpl=async()=>{calls++;return {ok:true,text:async()=>'User-agent: *\nAllow: /\n'};};
  const [a,b]=await Promise.all([
    fetchTextCached('https://example.com/robots.txt',{fetchImpl}),
    fetchTextCached('https://example.com/robots.txt',{fetchImpl})]);
  assert.equal(a,b);assert.equal(calls,1);
  clearFetchCache();
  await fetchTextCached('https://example.com/robots.txt',{fetchImpl});
  assert.equal(calls,2);
});

test('sitemap crawl: parallel page fetch, site score, cached aux files',async()=>{
  clearFetchCache();
  const page=n=>`<html lang="en"><head><title>Page ${n} unique title here</title></head><body><h1>Page ${n}</h1></body></html>`;
  const counts={};
  const fetchImpl=async url=>{
    counts[url]=(counts[url]||0)+1;
    const body=url.endsWith('/robots.txt')?'User-agent: *\nAllow: /\n'
      :url.endsWith('/sitemap.xml')?`<?xml version="1.0"?><urlset>${[1,2,3].map(n=>`<url><loc>https://example.com/p${n}</loc></url>`).join('')}</urlset>`
      :url.endsWith('/llms.txt')?'# Example\n'
      :page(url.slice(-1));
    return {ok:true,text:async()=>body};
  };
  assert.deepEqual(parseSitemapUrls('<urlset><url><loc>https://example.com/a</loc></url></urlset>'),['https://example.com/a']);
  const r=await auditRemoteSite('https://example.com/',{fetchImpl,concurrency:2});
  assert.equal(r.site,true);assert.equal(r.remote,true);assert.equal(r.pageCount,3);
  assert.ok(r.pages.every(p=>typeof p.score==='number'));
  assert.equal(counts['https://example.com/robots.txt'],1);
  assert.equal(counts['https://example.com/sitemap.xml'],1);
  assert.match(renderReport(r,'https://example.com/'),/Site score/);
});

import { progressBar } from '../scripts/lib/seo.mjs';

test('v0.5: every failed check has Problem -> Solution code, steps, verify',async()=>{
  const r=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  const failed=[...r.pages.flatMap(p=>p.checks),...r.siteChecks].filter(c=>c.status==='fail');
  assert.ok(failed.length>10);
  for(const c of failed){
    assert.ok(c.problem&&c.problem.includes(c.id),c.id);
    assert.ok(c.why,c.id);
    assert.ok(c.solution&&c.solution.length>10,c.id);
    assert.ok(Array.isArray(c.steps)&&c.steps.length>=3,c.id);
    assert.ok(c.verify&&/audit/.test(c.verify),c.id);
    if(c.effort==='auto'||['canonical','open-graph','robots-txt','sitemap','llms-txt','viewport','lang','twitter-card'].includes(c.id))
      assert.match(c.command||'',/scripts\/fix\.mjs .*--write/,c.id);
  }
  // Snippets use the user's own values.
  const single=auditHtml('<html><head><title>Demo Bakery</title></head><body><h1>Fresh bread</h1></body></html>',
    {url:'https://example.com/',target:'mysite',base:'https://example.com'});
  const byId=id=>single.checks.find(c=>c.id===id);
  assert.match(byId('canonical').solution,/href="https:\/\/example\.com\/"/);
  assert.match(byId('open-graph').solution,/og:title" content="Demo Bakery"/);
  assert.match(byId('robots-txt').solution,/Sitemap: https:\/\/example\.com\/sitemap\.xml/);
  assert.match(byId('llms-txt').solution,/# Demo Bakery/);
  assert.match(byId('canonical').command,/fix\.mjs mysite --base https:\/\/example\.com/);
  const md=renderReport(r,'multi');
  assert.match(md,/## Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify \(every failed check\)/);
  assert.match(md,/\*\*Problem:\*\*/); assert.match(md,/\*\*Why:\*\*/);
  assert.match(md,/\*\*Exact Solution:\*\*/); assert.match(md,/\*\*Code example:\*\*/); assert.match(md,/\*\*A-to-Z beginner steps:\*\*/);
  assert.match(md,/\*\*Verify:\*\*/); assert.match(md,/```html/);
  const html=renderHtmlReport(r,'multi');
  assert.match(html,/Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify \(every failed check\)/);
  assert.match(html,/<pre><code>/); assert.match(html,/<strong>Verify:<\/strong>/);
});

test('v0.5: visual percentage bars in Markdown and HTML',async()=>{
  assert.equal(progressBar(0),'░'.repeat(20)+' 0%');
  assert.equal(progressBar(100),'█'.repeat(20)+' 100%');
  assert.equal(progressBar(50),'█'.repeat(10)+'░'.repeat(10)+' 50%');
  assert.match(progressBar(null),/—/);
  const r=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  const md=renderReport(r,'multi');
  assert.match(md,/## Visual summary/);
  assert.match(md,/Overall score\s+[█░]{20} \d+%/);
  assert.match(md,/Technical\s+[█░]{20} \d+%/);
  assert.match(md,/AI-search\s+[█░]{20} \d+%/);
  assert.match(md,/Google\s+[█░]{20} \d+%/);
  assert.match(md,/AI answers\s+[█░]{20} \d+%/);
  assert.ok(md.indexOf('## Visual summary')<md.indexOf('## Top fixes'),'visual summary first');
  const html=renderHtmlReport(r,'multi');
  assert.match(html,/class="bar"/); assert.match(html,/bar-fill" style="width:\d+%/);
  assert.match(html,/Overall score: <strong>\d+%<\/strong>/);
});

test('csv report + drift compare',async()=>{
  const {renderCsvReport,compareReports,renderDrift}=await import('../scripts/lib/seo.mjs');
  const bad=await auditSite(join(root,'test/fixtures/multi-site'),{base:'https://example.com'});
  const csv=renderCsvReport(bad,'multi');
  assert.match(csv,/"target","page","score","check"/); assert.match(csv,/"canonical","fail"/);
  const good={score:100,site:true,pages:bad.pages.map(pg=>({path:pg.path,checks:pg.checks.map(c=>({...c,status:'pass',detail:'ok',proof:{...c.proof,status:'pass',observed:'ok'}}))})),siteChecks:bad.siteChecks.map(c=>({...c,status:'pass'}))};
  const d=compareReports(bad,good);
  assert.ok(d.delta>0); assert.ok(d.fixed.includes('canonical')); assert.equal(d.regressed.length,0);
  assert.match(renderDrift(d),/drift report/); assert.match(renderDrift(d),/▲ improved/);
});

import { detectJsShell, hreflangReciprocal, parseHtml, CRITICAL_SCORE_CAP } from '../scripts/lib/seo.mjs';

test('v0.8 scoring: critical cap, llms low weight, severity + evidence',async()=>{
  const d=await loadTarget(join(root,'test/fixtures/good-site'));
  const noindex=auditHtml(d.html.replace('</head>','<meta name="robots" content="noindex"></head>'),
    {robotsTxt:d.robotsTxt,sitemap:d.sitemap,llmsTxt:d.llmsTxt,url:'https://example.com/'});
  assert.equal(noindex.score,CRITICAL_SCORE_CAP);
  assert.equal(noindex.critical[0].id,'indexable');
  assert.match(renderReport(noindex,'x'),/🔴 Critical warnings/);
  assert.match(renderHtmlReport(noindex,'x'),/Critical warnings/);
  const blocked=auditHtml(d.html,{robotsTxt:'User-agent: *\nDisallow: /\n',sitemap:d.sitemap,llmsTxt:d.llmsTxt,url:'https://example.com/'});
  assert.equal(blocked.score,CRITICAL_SCORE_CAP);
  assert.ok(blocked.critical.some(c=>c.id==='robots-crawlers'));
  const llms=noindex.checks.find(c=>c.id==='llms-txt');
  assert.equal(llms.weight,1);
  for(const c of noindex.checks){
    assert.ok(['critical','high','medium','low'].includes(c.severity),c.id);
    assert.match(c.evidence,/example\.com\/ — observed:/,c.id);
  }
  const md=renderReport(noindex,'x'); assert.match(md,/\*\*Evidence:\*\*/);
});

test('v0.8 JS-rendering shell detection per framework, SSR passes',()=>{
  const shell=auditHtml('<html><head><title>App</title></head><body><div id="root"></div><script type="module" src="/assets/index-a1b2c3d4.js"></script></body></html>',
    {url:'https://example.com/'});
  const c=shell.checks.find(x=>x.id==='js-rendering');
  assert.equal(c.status,'fail'); assert.match(c.detail,/empty #root shell/);
  assert.match(c.solution,/Vite SPA/); assert.match(c.steps.join(' '),/prerender/i);
  const next=auditHtml('<html><head><title>App</title></head><body><div id="__next"></div><script src="/_next/static/chunks/main.js"></script></body></html>',{});
  assert.match(next.checks.find(x=>x.id==='js-rendering').steps.join(' '),/Server Component|generateMetadata/);
  const words=Array(320).fill('bread').join(' ');
  const ssr=auditHtml(`<html><head><title>App</title></head><body><div id="__next"><h1>Hi</h1><p>${words}</p></div><script src="/_next/static/chunks/main.js"></script></body></html>`,{});
  assert.equal(ssr.checks.find(x=>x.id==='js-rendering').status,'pass');
  assert.equal(detectJsShell(parseHtml('<html><body><h1>Real content here</h1></body></html>')).shell,false);
});

test('v0.8 hreflang reciprocal + x-default + self-reference',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mendserp-hreflang-'));
  const {writeFile,mkdir}=await import('node:fs/promises');
  await mkdir(join(dir,'bn'));
  const page=(title,alts)=>`<html lang="en"><head><title>${title} page title here</title>${alts}</head><body><h1>${title}</h1></body></html>`;
  await writeFile(join(dir,'index.html'),page('Home',
    '<link rel="alternate" hreflang="en" href="https://example.com/"><link rel="alternate" hreflang="bn" href="https://example.com/bn/">'));
  await writeFile(join(dir,'bn','index.html'),page('Bn',
    '<link rel="alternate" hreflang="bn" href="https://example.com/bn/">'));
  const r=await auditSite(dir,{base:'https://example.com'});
  const rec=r.siteChecks.find(c=>c.id==='hreflang-reciprocal');
  assert.equal(rec.status,'fail');
  assert.match(rec.detail,/no hreflang link back/);
  assert.match(rec.detail,/no x-default/);
  assert.ok(rec.evidence&&rec.solution&&rec.steps.length>=3);
  // Fix both sides + x-default -> passes.
  const full='<link rel="alternate" hreflang="en" href="https://example.com/"><link rel="alternate" hreflang="bn" href="https://example.com/bn/"><link rel="alternate" hreflang="x-default" href="https://example.com/">';
  await writeFile(join(dir,'index.html'),page('Home',full));
  await writeFile(join(dir,'bn','index.html'),page('Bn',full));
  const r2=await auditSite(dir,{base:'https://example.com'});
  assert.equal(r2.siteChecks.find(c=>c.id==='hreflang-reciprocal').status,'pass');
  assert.equal(hreflangReciprocal([{path:'index.html',hreflangs:[]}]).hasHreflang,false);
  const rel=auditHtml('<html><head><title>Some page title here</title><link rel="alternate" hreflang="bn" href="/bn/"></head><body><h1>x</h1></body></html>',
    {url:'https://example.com/'});
  assert.equal(rel.checks.find(c=>c.id==='hreflang').status,'fail');
  assert.match(rel.checks.find(c=>c.id==='hreflang').detail,/invalid\/relative/);
});

test('v0.8 fix applies to every page with per-file diff, idempotent',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mendserp-fixall-'));
  const {writeFile,mkdir}=await import('node:fs/promises');
  await mkdir(join(dir,'blog'));
  await writeFile(join(dir,'index.html'),'<html><head><title>Home Page Title</title></head><body><h1>Home</h1></body></html>');
  await writeFile(join(dir,'about.html'),'<html lang="en"><head><title>About Page Title</title><meta name="description" content="About us, in fifty to one hundred sixty characters of description text."></head><body><h1>About</h1></body></html>');
  await writeFile(join(dir,'blog','index.html'),'<html><head><title>Blog Page Title</title></head><body><h1>Blog</h1></body></html>');
  const dry=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com']);
  assert.match(dry.stdout,/Dry run — nothing written\. 3 of 3 page\(s\)/);
  assert.match(dry.stdout,/about\.html:[\s\S]*?\+ \[staged[^\]]*\] <link rel="canonical" href="https:\/\/example\.com\/about\.html">/);
  assert.match(dry.stdout,/blog\/index\.html:/);
  assert.doesNotMatch(await readFile(join(dir,'about.html'),'utf8'),/canonical/);
  await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  assert.match(await readFile(join(dir,'index.html'),'utf8'),/canonical" href="https:\/\/example\.com\/"/);
  assert.match(await readFile(join(dir,'about.html'),'utf8'),/canonical" href="https:\/\/example\.com\/about\.html"/);
  assert.match(await readFile(join(dir,'about.html'),'utf8'),/og:description/);
  assert.match(await readFile(join(dir,'blog','index.html'),'utf8'),/canonical" href="https:\/\/example\.com\/blog\/"/);
  assert.match(await readFile(join(dir,'blog','index.html'),'utf8'),/<html lang="en">/);
  const again=await run('node',[join(root,'scripts/fix.mjs'),dir,'--base','https://example.com','--write']);
  assert.match(again.stdout,/Applied to 0 of 3 page\(s\)/);
});

import { findChrome, diffRendered, renderWithChrome } from '../scripts/lib/render.mjs';
import { writeFile as wf, chmod } from 'node:fs/promises';

test('v0.8.1 --render diff: JS-only content and metadata are flagged',()=>{
  const served=`<html><head><title>Shell</title></head><body><div id="root"></div><script src="/assets/app-abc123.js"></script></body></html>`;
  const rendered=`<html lang="en"><head><title>Rendered Title Here</title><meta name="description" content="Only after JS"></head><body><div id="root"><h1>Hello rendered world</h1><p>${'real content words here '.repeat(30)}</p><a href="/menu">Menu</a></div></body></html>`;
  const d=diffRendered(served,rendered);
  assert.equal(d.available,true);
  assert.equal(d.contentJsOnly,true);
  assert.ok(d.onlyRendered.includes('meta-description'));
  assert.ok(d.onlyRendered.includes('h1'));
  assert.ok(d.words.rendered>d.words.served);
  assert.match(d.verdict,/JavaScript-dependent/);
  const ssr=diffRendered(rendered,rendered);
  assert.equal(ssr.contentJsOnly,false);
  assert.match(ssr.verdict,/already carries/);
});

test('v0.8.1 findChrome: explicit/env win, missing explicit is null',()=>{
  assert.equal(findChrome({explicit:'/bin/true'}),'/bin/true');
  assert.equal(findChrome({explicit:'/nope/chrome'}),null);
  assert.equal(findChrome({env:{MENDSERP_CHROME:'/bin/true',PATH:''}}),'/bin/true');
  assert.equal(findChrome({env:{PATH:''},exists:()=>false}),null);
});

test('v0.8.1 --render CLI with a fake Chrome, and missing-Chrome instructions',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mendserp-render-'));
  const fake=join(dir,'fake-chrome');
  await wf(fake,`#!/bin/sh\necho '<html lang="en"><head><title>Rendered Fake Title</title></head><body><h1>Hi</h1><p>${'word '.repeat(80)}</p></body></html>'\n`);
  await chmod(fake,0o755);
  const {stdout}=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/bad-site'),'--render','--chrome',fake]);
  assert.match(stdout,/Rendered diff \(--render, headless Chrome\)/);
  assert.match(stdout,/Rendered Fake Title/);
  const missing=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/bad-site'),'--render','--chrome','/nope/chrome']);
  assert.match(missing.stdout,/No Chrome\/Chromium was found/);
  assert.match(missing.stdout,/never downloads a browser/);
  // Core audit without --render is unchanged raw HTML.
  const plain=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--json']);
  assert.equal(JSON.parse(plain.stdout).renderDiff,undefined);
});

test('v0.8.1 renderWithChrome refuses non-http schemes',async()=>{
  const r=await renderWithChrome('javascript:alert(1)',{chromePath:'/bin/true'});
  assert.equal(r.available,false);
  assert.match(r.error,/Refusing/);
});

test('v0.8.2 proof traceability: recommendation traces to page/observed/exact change',async()=>{
  const r=await auditSite(join(root,'test/fixtures/bad-site'),{base:'https://example.com'});
  const c=r.pages[0].checks.find(x=>x.id==='canonical');
  assert.equal(c.proof.page,'index.html');
  assert.equal(c.proof.observed,'missing');
  assert.match(c.proof.exactChange,/rel="canonical"/);
  assert.ok(c.proof.recommendation&&c.proof.why&&c.proof.verify);
  const md=renderReport(r,'bad');
  assert.match(md,/## Proof trace/); assert.match(md,/\| `index\.html` \| canonical \| missing \|/);
  assert.match(renderHtmlReport(r,'bad'),/Proof trace/);
  const {renderCsvReport,compareReports,renderDrift,proofTraces}=await import('../scripts/lib/seo.mjs');
  assert.match(renderCsvReport(r,'bad'),/proof_exact_change/);
  assert.ok(proofTraces(r).every(t=>t.page&&t.check&&t.observed!==undefined&&t.exactChange));
  const good=await auditSite(join(root,'test/fixtures/good-site'),{base:'https://example.com'});
  const d=compareReports(r,good);
  const canon=d.fixedDetails.find(t=>t.check==='canonical');
  assert.equal(canon.page,'index.html');
  assert.equal(canon.before.observed,'missing');
  assert.match(canon.after.observed,/example\.com/);
  assert.ok(d.attribution.fixedWeight>0);
  const drift=renderDrift(d);
  assert.match(drift,/Before: fail — observed: missing/);
  assert.match(drift,/does not prove ranking/);
});

test('CI gate: clean JSON, exit 1 on regression vs baseline, 0 when clean',async()=>{
  const {writeFile}=await import('node:fs/promises');
  const dir=await mkdtemp(join(tmpdir(),'mendserp-ci-'));
  const basePath=join(dir,'baseline.json');
  const good=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--ci']);
  const clean=JSON.parse(good.stdout);
  assert.equal(clean.schemaVersion,1); assert.equal(clean.score,100);
  assert.equal(clean.gate.ok,true); assert.ok(!('parsed' in clean));
  assert.ok(clean.summary.passed>0&&clean.pages[0].checks[0].proof);
  await writeFile(basePath,good.stdout);
  // Same site vs its own baseline: clean, exit 0.
  const again=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--ci','--baseline',basePath]);
  assert.equal(JSON.parse(again.stdout).gate.regressions.length,0);
  // Regressed site: stdout is still parseable JSON, exit code is 1.
  await assert.rejects(
    run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/bad-site'),'--ci','--baseline',basePath]),
    e=>{assert.equal(e.code,1);const j=JSON.parse(e.stdout);
      assert.equal(j.gate.ok,false);assert.ok(j.gate.regressions.length>0);
      assert.ok(j.gate.regressions[0].check&&j.gate.regressions[0].before&&j.gate.regressions[0].after);
      assert.match(e.stderr,/CI gate failed/);return true;});
  // --fail-under gate, and invalid value is a usage error (exit 2).
  await assert.rejects(
    run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/bad-site'),'--ci','--fail-under','80']),
    e=>e.code===1&&/below --fail-under 80/.test(JSON.parse(e.stdout).gate.reasons.join(' ')));
  await assert.rejects(
    run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--fail-under','101']),
    e=>e.code===2);
  // Old full --json baselines still work as --baseline input.
  const full=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--json']);
  await writeFile(basePath,full.stdout);
  const vsOld=await run('node',[join(root,'scripts/audit.mjs'),join(root,'test/fixtures/good-site'),'--ci','--baseline',basePath]);
  assert.equal(JSON.parse(vsOld.stdout).gate.ok,true);
});
