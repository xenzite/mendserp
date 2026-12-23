// v1.6 complete-guide contract: every issue, every format.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditSite, renderReport, renderHtmlReport, renderCsvReport,
  cleanJsonReport, compareReports, renderDrift } from '../scripts/lib/seo.mjs';
import { hasCompleteGuide } from '../scripts/lib/guide.mjs';
import { renderIntelMarkdown, renderIntelHtml, renderIntelCsv } from '../scripts/lib/intel.mjs';
import { renderSarif, renderPrComment } from '../scripts/lib/workflow.mjs';
import { jobList, renderClientReport, renderClientMarkdown } from '../scripts/lib/distribution.mjs';
import { roadmap } from '../scripts/lib/suite.mjs';
import { parseRobots, parseSitemap, validateSchema } from '../scripts/lib/crawl.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const badSite = join(here, 'fixtures', 'bad-site');
const LABELS = ['Problem', 'Why', 'Exact Solution', 'A-to-Z beginner steps', 'Code example', 'Verify'];

async function fixture() {
  const result = await auditSite(badSite, { base: 'https://example.com' });
  result.crawl = { issues: [{ id: 'crawl-orphan', severity: 'high',
    url: 'https://example.com/orphan', page: 'https://example.com/orphan',
    problem: 'Orphan page has no internal links', evidence: 'inlinks 0',
    why: 'Orphans are hard to discover.', solution: '<a href="/orphan">Orphan</a>',
    solutionLang: 'html', steps: ['Add a link from a relevant page.'],
    verify: 'Re-run the crawl.' }], urls: [], health: 90,
    options: { maxPages: 100, maxDepth: 5, concurrency: 4, delayMs: 0, respectRobots: true },
    summary: { crawled: 1, ok: 1, errors: 0, redirects: 0, indexable: 1, orphans: 1, deep: 0, blocked: 0, sitemapUrls: 0, sitemaps: 0, externalLinks: 0, truncated: false } };
  result.intel = { kind: 'graph', title: 'Graph', health: 50, summary: {}, tables: [],
    issues: [{ id: 'graph-orphan', severity: 'high', page: '/orphan',
      problem: 'No internal links', evidence: 'inlinks 0', why: 'Discovery suffers.',
      solution: '<a href="/orphan">Orphan</a>', solutionLang: 'html',
      steps: ['Link from a relevant page.'], verify: 'Re-run graph.' }] };
  return result;
}

test('v1.6 every failed core/crawl/intel issue has the complete guide', async () => {
  const r = await fixture();
  const failed = [...r.pages.flatMap(p => p.checks), ...r.siteChecks]
    .filter(c => c.status === 'fail');
  assert.ok(failed.length > 5);
  for (const c of failed) assert.ok(hasCompleteGuide(c), c.id);
  const clean = cleanJsonReport(r, 'bad-site');
  assert.ok(clean.issues.length >= failed.length + 2);
  for (const i of clean.issues) assert.ok(hasCompleteGuide(i), i.id);
  for (const c of clean.checks.filter(c => c.status === 'fail'))
    assert.ok(hasCompleteGuide(c), c.id);
});

test('v1.6 Markdown/HTML/CSV/PR/client/roadmap/drift all carry the guide', async () => {
  const r = await fixture();
  const md = renderReport(r, 'bad-site');
  const html = renderHtmlReport(r, 'bad-site');
  const csv = renderCsvReport(r, 'bad-site');
  const pr = renderPrComment(r, 'bad-site');
  const clientHtml = renderClientReport(r, { target: 'bad-site' });
  const clientMd = renderClientMarkdown(r, { target: 'bad-site' });
  for (const [name, out] of Object.entries({ md, html, pr, clientHtml, clientMd }))
    for (const label of LABELS) assert.ok(out.includes(label), `${name} missing ${label}`);
  for (const col of ['exact_solution', 'beginner_steps', 'code_example', 'code_language'])
    assert.ok(csv.split('\n')[0].includes(col), `csv missing ${col}`);
  assert.ok(csv.includes('crawl-orphan') && csv.includes('graph-orphan'));
  assert.ok((pr.match(/<details>/g) || []).length >= 10, 'PR lists every grouped issue');
  const jobs = jobList(r);
  assert.ok(jobs.length >= 10);
  for (const j of jobs) assert.ok(hasCompleteGuide(j), j.id);
  const road = roadmap(r.intel.issues);
  assert.ok(hasCompleteGuide(road.tasks[0]));
  for (const col of ['exact_solution', 'beginner_steps', 'code_example'])
    assert.ok(road.taskCsv.split('\n')[0].includes(col));
  const drift = renderDrift(compareReports(r, r));
  for (const label of LABELS) assert.ok(drift.includes(label), `drift missing ${label}`);
});

test('v1.6 intel renderers + SARIF carry the guide', async () => {
  const r = await fixture();
  for (const out of [renderIntelMarkdown(r.intel, 'site'), renderIntelHtml(r.intel, 'site')])
    for (const label of LABELS) assert.ok(out.includes(label), label);
  assert.ok(renderIntelCsv(r.intel).split('\n')[0].includes('beginner_steps'));
  const sarif = renderSarif(r, 'bad-site');
  const run = sarif.runs[0];
  assert.ok(run.results.length > 5);
  for (const res of run.results) {
    assert.ok(res.properties.guide, res.ruleId);
    assert.ok(res.message.text.includes('Exact Solution:'), res.ruleId);
  }
  for (const rule of run.tool.driver.rules)
    assert.ok(rule.help.markdown.includes('A-to-Z beginner steps'), rule.id);
});

test('v1.6 raw deep-validation issues are full guide issues', () => {
  const issues = [
    ...parseRobots(null).issues,
    ...parseRobots('BadLine\nSitemap: /relative.xml').issues,
    ...parseSitemap(null).issues,
    ...validateSchema('<script type="application/ld+json">{"@type":"Product"}</script>',
      'https://example.com/p').issues,
  ];
  assert.ok(issues.length >= 4);
  for (const i of issues) assert.ok(hasCompleteGuide(i), i.id || i.message);
});
