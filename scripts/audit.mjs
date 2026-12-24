#!/usr/bin/env node
import { writeFile, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { loadTarget, auditHtml, auditSite, renderReport, renderHtmlReport, renderCsvReport, escapeHtml, cleanJsonReport, evaluateGate } from './lib/seo.mjs';
import { crawlSite } from './lib/crawl.mjs';
import { renderWithChrome, diffRendered, renderDiffMarkdown, renderDiffHtml } from './lib/render.mjs';
import { buildLinkGraph, analyzeContent, analyzeImages, frameworkFixPlan, combineIntel, renderIntelMarkdown, renderIntelHtmlSection, renderIntelCsv } from './lib/intel.mjs';
import { loadPages, detectForDir } from './lib/load-pages.mjs';
import { loadConfig, configDirForTarget } from './lib/config.mjs';
import { renderSarif, renderPrComment } from './lib/workflow.mjs';
import { parseLogs, analyzeLogs, analyzeAiBots, knownUrlsFrom, analyzeCitability,
  measureCwvChrome, analyzeAssets, buildCwvResult, fetchPsi } from './lib/logs-ai.mjs';
import { analyzeAccessibility, analyzeLocalEcommerce, validateLlmsTxt,
  generateLlmsTxt, analyzeSecurityConfigFiles, fetchSecurityHeaders } from './lib/depth.mjs';
import { loadPlugins, runPluginChecks, renderClientReport } from './lib/distribution.mjs';
import { normalizeLang, SUPPORTED_LANGS } from './lib/i18n.mjs';
const args=process.argv.slice(2);
const flagVal=name=>{const i=args.indexOf(name);return i>-1?args[i+1]:null;};
const VALUE_FLAGS=['--out','--lang','--html','--base','--concurrency','--csv','--chrome','--render-timeout','--baseline','--fail-under','--max-pages','--max-depth','--crawl-delay','--timeout','--max-bytes','--framework','--map','--config','--sarif','--pr-comment','--logs','--known','--sitemap','--robots','--psi-strategy','--client-report','--client','--logo','--prepared-by','--search','--user-agent','--render-mode','--pdf','--compare'];
const target=args.find((a,i)=>!a.startsWith('--')&&!VALUE_FLAGS.includes(args[i-1]));
if(!target){console.error('Usage: node scripts/audit.mjs <url|file|dir> [--crawl [--max-pages 100] [--max-depth 5] [--crawl-delay 100] [--timeout 10000] [--max-bytes 2097152] [--ignore-robots] [--allow-private]] [--render] [--chrome /path/to/chrome] [--concurrency 4] [--json] [--ci [--baseline baseline.json] [--fail-under 80]] [--out report.md] [--html report.html] [--csv report.csv] [--base https://example.com] [--lang bn] [--intel [--framework next|astro|wordpress|shopify|hugo|static] [--map link-map.html]] [--config mendserp.config.json] [--no-config] [--sarif report.sarif] [--pr-comment comment.md] [--logs access.log [--sitemap sitemap.xml] [--robots robots.txt]] [--citability] [--cwv [--psi]] [--depth] [--keywords [--search gsc.csv]] [--client-report client.html [--client Name] [--logo url]] [--lang bn|es|hi|pt|fr|de]');process.exit(2);}
// Numeric flag validation: a typo must be a usage error, never a silent
// fallback that crawls more (or faster) than the user asked.
const numFlag=(name,def,{min,max}={})=>{
  const raw=flagVal(name);if(raw==null)return def;
  const n=Number(raw);
  if(!Number.isFinite(n)||(min!=null&&n<min)||(max!=null&&n>max)){
    console.error(`${name} needs a number${min!=null?` from ${min}`:''}${max!=null?` to ${max}`:''}, got: ${raw}`);process.exit(2);}
  return n;
};
// CI gate: --ci prints only clean, stable JSON (schemaVersion 1) to stdout
// and exits 1 when the gate fails — a regression vs --baseline, a score
// below --fail-under, or (with neither given) any critical check failing.
// --baseline/--fail-under also work without --ci (human report, same exit).
const langFlag=flagVal('--lang');
if(langFlag&&!normalizeLang(langFlag)){console.error(`--lang must be one of: ${SUPPORTED_LANGS.join(', ')}`);process.exit(2);}
const ci=args.includes('--ci');
const baselinePath=flagVal('--baseline');
const failUnderRaw=flagVal('--fail-under');
const failUnder=failUnderRaw==null?null:Number(failUnderRaw);
if(failUnderRaw!=null&&(!Number.isFinite(failUnder)||failUnder<0||failUnder>100)){
  console.error(`--fail-under needs a number from 0 to 100, got: ${failUnderRaw}`);process.exit(2);}
const base=flagVal('--base');
// SSRF guard is on by default for every remote fetch (see docs/COMMANDS.md).
// --allow-private is only for auditing your OWN local dev server.
const allowPrivate=args.includes('--allow-private');
const isUrl=/^https?:\/\//.test(target);
// v1.1 project config: mendserp.config.json next to the target (or in the
// cwd for URL targets), --config to point elsewhere, --no-config to skip.
// Invalid config is a usage error (exit 2), never silently ignored.
let config=null,configPath=null;
if(!args.includes('--no-config')){
  try{({config,path:configPath}=await loadConfig({explicit:flagVal('--config'),targetDir:await configDirForTarget(target)}));}
  catch(e){console.error(e.message);process.exit(2);}
  if(configPath)console.error(`Using config: ${configPath}`);
}
const userAgent=flagVal('--user-agent')||undefined;
const autoMode=isUrl&&!args.includes('--no-auto')&&!args.includes('--single')&&!args.includes('--crawl')&&flagVal('--max-pages')==null&&!args.includes('--ci')&&!flagVal('--baseline');
const crawl=isUrl&&!autoMode&&(args.includes('--crawl')||flagVal('--max-pages')!=null);
let result, servedHtml=null, renderTarget=target;
if(autoMode||args.includes('--auto')){
  const {autoAudit,renderAutoMarkdown,renderAutoHtml}=await import('./lib/auto.mjs');
  result=await autoAudit(target,{maxPages:Math.floor(numFlag('--max-pages',50,{min:1,max:100000})),
    maxDepth:Math.floor(numFlag('--max-depth',3,{min:0,max:50})),
    lang:flagVal('--lang')||'en',render:args.includes('--no-render')?'never':'auto',securityConsent:args.includes('--security-consent'),
    timeoutMs:numFlag('--timeout',30000,{min:100,max:120000}),allowPrivate,config,userAgent});
  result._autoRender={md:renderAutoMarkdown(result,target),html:renderAutoHtml(result,target)};
}else if(crawl){
  // Link-following BFS crawl: sitemap seed + internal links, robots
  // respected, SSRF-guarded, rate-limited. See scripts/lib/crawl.mjs.
  result=await crawlSite(target,{
    maxPages:Math.floor(numFlag('--max-pages',100,{min:1,max:100000})),
    maxDepth:Math.floor(numFlag('--max-depth',5,{min:0,max:50})),
    concurrency:Math.max(1,Math.floor(numFlag('--concurrency',4,{min:1,max:32}))),
    delayMs:numFlag('--crawl-delay',100,{min:0,max:60000}),
    timeoutMs:numFlag('--timeout',10000,{min:100,max:120000}),
    maxBytes:Math.floor(numFlag('--max-bytes',2*1024*1024,{min:1024,max:64*1024*1024})),
    respectRobots:!args.includes('--ignore-robots'),
    allowPrivate,config,userAgent});
}else if(!isUrl&&(await stat(target)).isDirectory()){
  result=await auditSite(target,{base,config});
  renderTarget=join(target,'index.html');
}else{
  const data=await loadTarget(target,{allowPrivate});
  servedHtml=data.html;
  result=auditHtml(data.html,{...data,url:data.url||(base?base.replace(/\/$/,'')+'/':null),target,base,fixTarget:data.dir||null,config});
}
// v1.0 Graph+Fix intelligence (--intel): link graph, content, images and
// framework fix plan for a local site folder, appended to every report
// format. Score is unchanged — intelligence is evidence, not a new grade.
if(args.includes('--intel')){
  if(isUrl||crawl){console.error('--intel needs a local site folder (graph/content/image analysis reads your files). For a live site, crawl first (--crawl --json) and use: node scripts/intel.mjs compare you.json competitor.json');process.exit(2);}
  const {dir:siteDir,pages:ipages,fileInfo}=await loadPages(target,{base});
  const graph=buildLinkGraph(ipages);
  const framework=await detectForDir(siteDir,ipages,flagVal('--framework'));
  const {analyzeKeywordSuggestions:aks}=await import('./lib/keywords.mjs');
  result.intel=combineIntel([graph,analyzeContent(ipages),analyzeImages(ipages,{fileInfo}),aks(ipages),
    frameworkFixPlan(ipages,{framework,base,graph})]);
  if(flagVal('--map')){
    const {renderGraphHtml}=await import('./lib/intel.mjs');
    await writeFile(flagVal('--map'),renderGraphHtml(graph));
    console.error(`Link map written to ${flagVal('--map')}`);
  }
}
// Optional headless rendering diff. Core audit above always grades the
// served HTML; --render only adds a served-vs-rendered comparison, using a
// system Chrome/Chromium if one exists. Nothing is downloaded.
if(args.includes('--render')){
  if(servedHtml==null){try{servedHtml=(await loadTarget(target,{allowPrivate})).html;}catch{servedHtml='';}}
  const rendered=await renderWithChrome(renderTarget,{chromePath:flagVal('--chrome'),timeoutMs:Math.max(5000,+flagVal('--render-timeout')||30000)});
  result.renderDiff=rendered.available?{...diffRendered(servedHtml,rendered.html),url:rendered.url,chrome:rendered.chrome}:rendered;
  if(!result.renderDiff.available)console.error(`--render skipped: ${result.renderDiff.error||'no Chrome/Chromium found'}\n${result.renderDiff.instructions||''}`);
}
// v1.2 Logs+AI: --logs (local file only, never uploaded), --citability
// (local folder), --cwv (own Chrome lab; --psi adds BYOK field data).
// Appended to every report format; the audit score is unchanged.
{
  const parts=[];
  if(flagVal('--logs')){
    const parsed=parseLogs(await readFile(flagVal('--logs'),'utf8'));
    let knownUrls=[];
    for(const f of [flagVal('--sitemap'),flagVal('--known')].filter(Boolean))
      knownUrls=knownUrls.concat(knownUrlsFrom(await readFile(f,'utf8')));
    parts.push(analyzeLogs(parsed.entries,{knownUrls,skipped:parsed.skipped,formats:parsed.formats}));
    let robotsTxt=flagVal('--robots')?await readFile(flagVal('--robots'),'utf8'):null;
    if(robotsTxt==null&&!isUrl){try{robotsTxt=await readFile(join(target,'robots.txt'),'utf8');}catch{}}
    parts.push(analyzeAiBots(parsed.entries,{robotsTxt,base:base||'https://example.com'}));
  }
  if(args.includes('--citability')){
    if(isUrl||crawl){console.error('--citability needs a local site folder. For a live site, save its HTML or run intel citability on the build output.');process.exit(2);}
    const {dir:siteDir,pages:cpages}=await loadPages(target,{base});
    const htmlByUrl={};
    for(const pg of cpages)htmlByUrl[pg.url]=await readFile(pg.file,'utf8');
    let robotsTxt=null,llmsTxt=null;
    try{robotsTxt=await readFile(join(siteDir,'robots.txt'),'utf8');}catch{}
    try{llmsTxt=await readFile(join(siteDir,'llms.txt'),'utf8');}catch{}
    parts.push(analyzeCitability(cpages,{htmlByUrl,robotsTxt,llmsTxt}));
  }
  if(args.includes('--cwv')){
    const cwvTarget=isUrl?target:renderTarget;
    const measured=await measureCwvChrome(cwvTarget,{chromePath:flagVal('--chrome')});
    let assets=measured.available?analyzeAssets({html:measured.html,resources:measured.resources,pageUrl:cwvTarget}):null;
    let psi=null;
    if(args.includes('--psi')){
      if(!isUrl){console.error('--psi needs a public https URL target');process.exit(2);}
      try{psi=await fetchPsi(target,{apiKey:process.env.MENDSERP_PSI_KEY||process.env.PAGESPEED_API_KEY,strategy:flagVal('--psi-strategy')||'mobile'});}
      catch(e){console.error(`cwv: ${e.message}`);process.exit(2);}
    }
    parts.push(buildCwvResult({url:cwvTarget,lab:measured.available?measured.lab:null,assets,psi,chromeError:measured.available?null:(measured.error||'no Chrome')}));
  }
  if(parts.length){
    result.logsAi=combineIntel(parts);
    result.logsAi.kind='logs-ai';result.logsAi.title='Logs + AI (v1.2)';
  }
}

// v1.3 Depth: --depth appends accessibility + local/e-commerce +
// llms.txt validation (local folder) or security headers (live URL).
// Community plugins from mendserp.config.json run automatically for
// local folders. Score unchanged — depth is evidence, not a new grade.
{
  const parts=[];
  if(args.includes('--depth')){
    if(isUrl&&!crawl){
      try{parts.push(await fetchSecurityHeaders(target,{allowPrivate}));}
      catch(e){console.error(`--depth security: ${e.message}`);}
    }else if(!isUrl){
      const {dir:siteDir,pages:dPages}=await loadPages(target,{base});
      for(const pg of dPages)pg.html=await readFile(pg.file,'utf8');
      parts.push(analyzeAccessibility(dPages));
      parts.push(analyzeLocalEcommerce(dPages));
      let llmsTxt=null;
      try{llmsTxt=await readFile(join(siteDir,'llms.txt'),'utf8');}catch{}
      parts.push(llmsTxt!=null
        ? validateLlmsTxt(llmsTxt,{knownUrls:dPages.map(pg=>pg.url)})
        : {...validateLlmsTxt(generateLlmsTxt(dPages,{base}),{knownUrls:dPages.map(pg=>pg.url)}),
           title:'llms.txt generated preview + validated (#25) — create with: intel llms <dir> --write'});
      const cfgFiles={};
      for(const name of ['_headers','vercel.json','.htaccess','nginx.conf','netlify.toml']){
        try{cfgFiles[name]=await readFile(join(siteDir,name),'utf8');}catch{}
      }
      if(Object.keys(cfgFiles).length)parts.push(analyzeSecurityConfigFiles(cfgFiles));
      for(const pg of dPages)delete pg.html;
    }else{
      console.error('--depth with --crawl: run intel a11y/local/ecommerce on the build folder, and intel security on the live URL');
    }
  }
  if(config?.plugins?.length&&!isUrl){
    const {dir:siteDir,pages:pPages}=await loadPages(target,{base});
    for(const pg of pPages)pg.html=await readFile(pg.file,'utf8');
    const {plugins,errors}=await loadPlugins(config.plugins,{baseDir:config.configDir||siteDir});
    if(errors.length){for(const e of errors)console.error(e);process.exit(2);}
    parts.push(await runPluginChecks(plugins,pPages));
    for(const pg of pPages)delete pg.html;
  }
  if(parts.length){
    result.depth=combineIntel(parts);
    result.depth.kind='depth';result.depth.title='Depth + Distribution (v1.3)';
  }
}
// v1.4 Content + keyword suggestions (--keywords): problems per page +
// which content/keywords to work on next, evidence from the site's own
// titles/headings/anchors/URLs. No invented search volume; --search
// gsc.csv merges only the owner's real impressions/position. Score
// unchanged — suggestions are evidence, not a new grade.
if(args.includes('--keywords')){
  if(isUrl||crawl){console.error('--keywords needs a local site folder (it reads your pages). For a live site, save its HTML/build output and run: node scripts/intel.mjs keywords <dir>');process.exit(2);}
  const {pages:kpages}=await loadPages(target,{base});
  let searchRows=[],searchSource=null;
  if(flagVal('--search')){
    const {parseSearchCsv}=await import('./lib/intel.mjs');
    const parsed=parseSearchCsv(await readFile(flagVal('--search'),'utf8'));
    if(!parsed.rows.length){console.error(`--search: no data rows recognized in ${flagVal('--search')}. Export Queries from Google Search Console or Search Keywords from Bing Webmaster Tools as CSV.`);process.exit(2);}
    searchRows=parsed.rows;searchSource=parsed.source;
  }
  const {analyzeKeywordSuggestions}=await import('./lib/keywords.mjs');
  result.keywords=analyzeKeywordSuggestions(kpages,{searchRows,searchSource});
}
if(flagVal('--pdf')){
  const {renderPdfReport}=await import('./lib/phase-a.mjs');
  await writeFile(flagVal('--pdf'),renderPdfReport(result,target));
  console.error(`PDF report written to ${flagVal('--pdf')}`);
}
if(flagVal('--compare')){
  if(!result.auto){console.error('--compare needs a live URL auto audit');process.exit(2);}
  const {autoAudit}=await import('./lib/auto.mjs');
  const {compareAudits,renderCompareMarkdown}=await import('./lib/phase-a.mjs');
  const rival=await autoAudit(flagVal('--compare'),{maxPages:30,securityConsent:args.includes('--security-consent'),allowPrivate,config,userAgent});
  result.competitor=compareAudits(result,rival);
  result._compareMd=renderCompareMarkdown(result.competitor);
}
const htmlOut=flagVal('--html');
const csvOut=flagVal('--csv');
if(csvOut){ if(result.auto){const {renderIssuesCsv}=await import('./lib/phase-a.mjs'); await writeFile(csvOut,renderIssuesCsv(result,target));} else await writeFile(csvOut,renderCsvReport(result,target)); }
if(htmlOut){
  let html=result._autoRender?result._autoRender.html:renderHtmlReport(result,target);
  if(result.intel)html=html.replace('</main>',`<div class="card">${renderIntelHtmlSection(result.intel,target)}</div></main>`);
  if(result.logsAi)html=html.replace('</main>',`<div class="card">${renderIntelHtmlSection(result.logsAi,target)}</div></main>`);
  if(result.depth)html=html.replace('</main>',`<div class="card">${renderIntelHtmlSection(result.depth,target)}</div></main>`);
  if(result.keywords)html=html.replace('</main>',`<div class="card">${renderIntelHtmlSection(result.keywords,target)}</div></main>`);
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
// v1.1 workflow outputs: SARIF for GitHub code scanning, PR-comment
// Markdown for the Action. Written regardless of stdout format; the gate
// verdict (when any) is embedded in the comment.
const sarifOut=flagVal('--sarif');
if(sarifOut){await writeFile(sarifOut,JSON.stringify(renderSarif(result,target),null,2)+'\n');console.error(`SARIF report written to ${sarifOut}`);}
const prCommentOut=flagVal('--pr-comment');
if(prCommentOut){await writeFile(prCommentOut,renderPrComment(result,target,{gate}));console.error(`PR comment written to ${prCommentOut}`);}
// --out writes the Markdown report in every mode (the GitHub Action runs
// --ci for clean JSON on stdout and still needs the .md artifact); in
// --ci/--json modes the note goes to stderr so stdout stays parseable.
const clientReportOut=flagVal('--client-report');
if(clientReportOut){
  const reportCfg=config?.report||{};
  await writeFile(clientReportOut,renderClientReport(result,{target,
    client:flagVal('--client')||reportCfg.client||null,
    logo:flagVal('--logo')||reportCfg.logo||null,
    preparedBy:flagVal('--prepared-by')||reportCfg.preparedBy||null,
    footer:reportCfg.footer||null}));
  console.error(`Client report (print/PDF-ready, job-numbered) written to ${clientReportOut}`);
}
const out=flagVal('--out');
let report=null;
if(out||(!ci&&!args.includes('--json'))){
  report=result._autoRender?result._autoRender.md:renderReport(result,target,flagVal('--lang')||'en');
  if(result.intel)report+=`\n${renderIntelMarkdown(result.intel,target)}`;
  if(result.logsAi)report+=`\n${renderIntelMarkdown(result.logsAi,target)}`;
  if(result.depth)report+=`\n${renderIntelMarkdown(result.depth,target)}`;
  if(result.keywords)report+=`\n${renderIntelMarkdown(result.keywords,target)}`;
  if(result.renderDiff)report+=`\n${renderDiffMarkdown(result.renderDiff)}`;
  if(result._compareMd)report+=`\n${result._compareMd}`;
  if(out)await writeFile(out,report);
}
if(ci){
  console.log(JSON.stringify(cleanJsonReport(result,target,gate),null,2));
  if(out)console.error(`Score ${result.score}/100 — report written to ${out}`);
}else if(args.includes('--json')){
  const {_autoRender,...cleanResult}=result;console.log(JSON.stringify({target,...cleanResult},null,2));
  if(out)console.error(`Score ${result.score}/100 — report written to ${out}`);
}else if(out){
  console.log(`Score ${result.score}/100 — report written to ${out}${htmlOut?`, HTML report written to ${htmlOut}`:''}`);
}else{
  console.log(report);
  if(htmlOut)console.log(`HTML report written to ${htmlOut}`);
}
if(gate&&!gate.ok){
  // Reasons go to stderr so --ci stdout stays parseable JSON.
  for(const r of gate.reasons)console.error(`CI gate failed: ${r}`);
  process.exitCode=1;
}
