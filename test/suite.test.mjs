import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPage } from '../scripts/lib/intel.mjs';
import { FUNCTION_REGISTRY, analyzeFunctionRegistry, analyzeTemplates,
  analyzeHistory, renderDashboard, parseBacklinks, analyzeBacklinks,
  parseRanks, analyzeRanks, clusterKeywords, contentBrief, topicalMap,
  competitorContentGap, parseCitations, analyzeCitations, promptLibrary,
  parseAnalytics, analyzeAnalytics, analyzeReviews, analyzeFeed,
  generateFiles, robotsTest, analyzeSuite, roadmap, analyzeAllSuite } from '../scripts/lib/suite.mjs';
const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const page = (url, body, head='') => { const p = extractPage(
  `<!DOCTYPE html><html lang="en"><head><title>${url} guide title</title>`+
  `<meta name="description" content="A useful description for ${url} page here.">${head}</head><body>${body}</body></html>`, url);
  p.html = `<!DOCTYPE html><html><head><title>x</title></head><body>${body}</body></html>`; return p; };

test('registry: exactly 100, unique, existing+new, honest labels', () => {
  assert.equal(FUNCTION_REGISTRY.length, 100);
  assert.equal(new Set(FUNCTION_REGISTRY.map(f=>f.id)).size, 100);
  assert.equal(new Set(FUNCTION_REGISTRY.map(f=>f.name)).size, 100);
  const r = analyzeFunctionRegistry();
  assert.equal(r.summary.existing + r.summary.newInSuite, 100);
  assert.match(r.honesty, /never invented/);
});

test('templates/history/dashboard', () => {
  const pages=[page('/blog/1','<h1>A</h1>'),page('/blog/2','<h1>B</h1>'),page('/blog/3','<h1>C</h1>')];
  const audit=pages.map(p=>({url:p.url,checks:[{id:'meta-description',status:'fail'}]}));
  const t=analyzeTemplates(pages,audit);
  assert.ok(t.issues.some(i=>i.id==='template-issue'));
  const h=analyzeHistory([{date:'2026-01-01',target:'x',score:60,pageCount:3},{date:'2026-02-01',target:'x',score:80,pageCount:3}]);
  assert.equal(h.summary.trendDelta,20);
  assert.match(renderDashboard(h),/80\/100/);
});

test('backlinks/ranks/citations/analytics/reviews/feed imports', () => {
  const bl=parseBacklinks('source_url,target_url,anchor_text,rel\nhttps://a.com/x,https://me.com/,Mendserp,dofollow\nhttps://b.com/y,https://me.com/guide,seo guide,nofollow\n');
  const prev=parseBacklinks('source_url,target_url,anchor_text\nhttps://old.com/z,https://me.com/,old\n');
  const comp=parseBacklinks('source_url,target_url,anchor_text\nhttps://gap.com/g,https://rival.com/,rival\n');
  const r=analyzeBacklinks(bl,{previous:prev,competitor:comp,brand:'Mendserp'});
  assert.equal(r.summary.referringDomains,2); assert.equal(r.summary.newLinks,2);
  assert.equal(r.summary.lostLinks,1); assert.equal(r.summary.linkGapDomains,1);
  const ranks=analyzeRanks(parseRanks('keyword,url,position,previous_position,location,serp_feature,lat,lng\nseo tool,https://me.com/,3,9,Dhaka,featured snippet,23.8,90.4\nseo audit,https://me.com/a,15,8,Dhaka,,23.8,90.4\n'));
  assert.equal(ranks.summary.top3,1); assert.equal(ranks.summary.gridPoints,2);
  assert.ok(ranks.issues.some(i=>i.id==='rank-drop'));
  const cit=analyzeCitations(parseCitations('prompt,engine,brand,cited_url,answer\nbest seo tool,ChatGPT,Mendserp,https://me.com/,Mendserp is great and reliable\nbest seo tool,Perplexity,Rival,https://rival.com/,Rival is popular\n'),{brand:'Mendserp',domain:'me.com'});
  assert.equal(cit.summary.shareOfVoicePct,50);
  const an=analyzeAnalytics(parseAnalytics('page,sessions,conversions,revenue,source\n/,1000,50,500,google\n/guide,200,0,0,chatgpt.com\n'));
  assert.equal(an.summary.aiReferralSessions,200); assert.equal(an.rows[0].revenuePerSession,0.5);
  const rev=analyzeReviews('rating,review,date,source\n5,Great fast service,2026-01-01,Google\n1,Bad slow,2026-01-02,Google\n');
  assert.equal(rev.summary.averageRating,3);
  const feed=analyzeFeed('id,title,link,price,availability,image_link\n1,Shoe,https://me.com/s,10 USD,in stock,https://me.com/i.jpg\n1,Shoe2,https://me.com/s2,,weird,\n');
  assert.ok(feed.issues.some(i=>i.id==='feed-duplicate-id'));
  assert.ok(feed.issues.some(i=>i.id==='feed-missing-field'));
});

test('clusters/brief/topical/gap/prompts', () => {
  const c=clusterKeywords(['seo audit tool','seo audit checklist','keyword research tool']);
  assert.ok(c.clusters.length>=2);
  const pages=[page('/seo','<h1>SEO Audit</h1><h2>What is an SEO audit?</h2><p>An SEO audit checks technical health, content quality and internal links so search engines can crawl and understand every important page.</p>')];
  assert.ok(contentBrief('seo audit',pages).brief.outline.length>3);
  assert.ok(topicalMap(pages).summary.topics>=1);
  const gap=competitorContentGap(pages,[page('/r','<h1>Backlink Outreach</h1>')]);
  assert.ok(gap.summary.gapTerms>=1);
  assert.ok(promptLibrary({brand:'Mendserp',topic:'SEO tool',competitors:['Rival']}).prompts.length>=12);
});

test('generators/robots/suite/roadmap/all', () => {
  const pages=[page('/','<h1>Home</h1><h2>What is Mendserp?</h2><p>Mendserp is an open source SEO audit tool that fixes deterministic problems inside any AI coding agent for owners.</p><img src="/hero.webp" alt="Hero">'),
    page('/guide','<h1>Guide</h1><p>'+'word '.repeat(80)+'</p>')];
  const g=generateFiles(pages,{base:'https://example.com',siteName:'Mendserp',locales:['en','bn']});
  assert.ok(g.files.some(f=>f.path.endsWith('sitemap.xml')));
  assert.ok(g.files.some(f=>f.path.endsWith('image-sitemap.xml')));
  assert.ok(g.files.some(f=>f.path.endsWith('faq-schema.json')));
  assert.ok(g.files.some(f=>f.path.endsWith('hreflang.json')));
  assert.equal(robotsTest('User-agent: *\nDisallow: /private/\n','https://x.com/private/a').allowed,false);
  assert.equal(robotsTest('User-agent: *\nDisallow: /private/\nAllow: /private/public\n','https://x.com/private/public').allowed,true);
  const s=analyzeSuite(pages);
  assert.ok(s.summary.pages===2);
  const road=roadmap(s.issues);
  assert.match(road.taskCsv,/^id,check/);
  const all=analyzeAllSuite(pages,{base:'https://example.com'});
  assert.equal(all.summary.functions,100);
});

test('CLI: functions, suite, backlinks, generate dry-run', async () => {
  const dir=await mkdtemp(join(tmpdir(),'mendserp-suite-'));
  await writeFile(join(dir,'index.html'),'<!DOCTYPE html><html lang="en"><head><title>Home guide</title><meta name="description" content="A useful home page description for testing suite."></head><body><h1>Home</h1><p>'+'useful content '.repeat(40)+'</p></body></html>');
  const fn=await run('node',['scripts/intel.mjs','functions','--json'],{cwd:root});
  assert.equal(JSON.parse(fn.stdout).summary.functions,100);
  const suite=await run('node',['scripts/intel.mjs','suite',dir,'--json'],{cwd:root});
  assert.equal(JSON.parse(suite.stdout).summary.functions,100);
  const csv=join(dir,'bl.csv');await writeFile(csv,'source_url,target_url,anchor_text\nhttps://a.com/,https://me.com/,brand\n');
  const bl=await run('node',['scripts/intel.mjs','backlinks',csv,'--json'],{cwd:root});
  assert.equal(JSON.parse(bl.stdout).summary.links,1);
  const gen=await run('node',['scripts/intel.mjs','generate',dir,'--json'],{cwd:root});
  assert.ok(JSON.parse(gen.stdout).files.length>=8);
});
