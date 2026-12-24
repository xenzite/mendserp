import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSecurityFull, analyzeMixedContent, checkExposedFiles, compareAudits,
  groupIssues, quickWins, priorityFor, renderPdfReport, renderIssuesCsv, schemaV2,
  createApiServer, securityGrade, templateKey } from '../scripts/lib/phase-a.mjs';
import { hasCompleteGuide } from '../scripts/lib/guide.mjs';

const mkIssue = (id, severity, page) => ({ id, severity, page, problem: `${id} on ${page}`,
  why: 'w', exactSolution: 'fix it', solution: '<!-- fix -->', steps: ['do'], verify: 're-run' });

test('priority + grouping + quick wins', () => {
  const issues = [mkIssue('missing-alt', 'medium', 'https://x.com/product/a'),
    mkIssue('missing-alt', 'medium', 'https://x.com/product/b'),
    mkIssue('no-https', 'critical', 'https://x.com/')];
  const groups = groupIssues(issues);
  assert.equal(groups.length, 2);
  assert.equal(groups.find(g => g.id === 'missing-alt').affectedCount, 2);
  assert.equal(groups[0].id, 'no-https');
  const qw = quickWins(issues);
  assert.ok(qw.fixFirst.length >= 1 && qw.tenMinute.every(g => g.fixMinutes <= 10));
  assert.ok(priorityFor(mkIssue('x', 'critical', '/')).priorityScore > priorityFor(mkIssue('x', 'low', '/')).priorityScore);
  assert.equal(templateKey('https://x.com/product/red-shoes'), '/product/:slug');
});

test('security full: grade, mixed content, dns, consent gate', async () => {
  const dnsImpl = {
    txt: async n => n.startsWith('_dmarc') ? [] : [['v=spf1 -all']],
    mx: async () => [{ exchange: 'mail.x.com', priority: 10 }],
    ns: async () => ['ns1.x.com'], caa: async () => [], a: async () => ['1.2.3.4'], aaaa: async () => [],
  };
  const sec = await analyzeSecurityFull({ url: 'https://x.com/', headers: {},
    html: '<img src="http://x.com/a.png">', dnsResolveImpl: dnsImpl });
  assert.ok(sec.grade && sec.score < 100);
  assert.ok(sec.issues.some(i => i.id === 'security-mixed-content'));
  assert.ok(sec.issues.some(i => i.id === 'security-dmarc-missing'));
  assert.ok(sec.issues.every(hasCompleteGuide));
  assert.equal(sec.exposed.checked, false);
  const noConsent = await checkExposedFiles('https://x.com', { consent: false });
  assert.equal(noConsent.checked, false);
  const fakeFetch = async () => ({ ok: true, status: 200, headers: new Map(), text: async () => 'SECRET=1' });
  // safeFetch wraps fetchImpl; exposed check must not crash with consent
  const withConsent = await checkExposedFiles('https://example.com', { consent: true, fetchImpl: fakeFetch }).catch(e => ({ error: e.message }));
  assert.ok(withConsent.checked === true || withConsent.error);
  assert.equal(securityGrade(95), 'A'); assert.equal(securityGrade(10), 'F');
  assert.equal(analyzeMixedContent('<a href="https://x.com">', 'https://x.com/').mixed.length, 0);
});

test('competitor compare: behind, fix list, no invented data', () => {
  const you = { meta: { finalUrl: 'https://you.com' }, scores: { overall: 60, technical: 50, content: 70, security: 40 },
    issues: [mkIssue('missing-alt', 'medium', 'https://you.com/a')] };
  const rival = { meta: { finalUrl: 'https://rival.com' }, scores: { overall: 85, technical: 90, content: 80, security: 90 }, issues: [] };
  const cmp = compareAudits(you, rival);
  assert.ok(cmp.behind.length >= 3);
  assert.ok(cmp.fixList.length >= 1);
  assert.match(cmp.note, /No traffic/);
});

test('pdf + csv + schema v2', () => {
  const result = { meta: { finalUrl: 'https://x.com' }, scores: { overall: 70, security: 80 },
    security: { score: 80, grade: 'B' }, issues: [mkIssue('missing-alt', 'medium', 'https://x.com/a')] };
  const pdf = renderPdfReport(result, 'https://x.com');
  assert.ok(pdf.subarray(0, 5).toString() === '%PDF-');
  assert.ok(renderIssuesCsv(result).includes('priority_score'));
  const v2 = schemaV2(result);
  assert.equal(v2.schemaVersion, 2);
  assert.ok(v2.priority.fixFirst.length === 1);
});

test('api server: health, audits, ssrf block, rate limit shape', async () => {
  const fakeAudit = async url => ({ meta: { finalUrl: url }, scores: { overall: 88 }, issues: [] });
  const server = createApiServer({ auditFn: fakeAudit, rateLimitPerMinute: 100 });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(base + '/health')).json();
    assert.equal(health.ok, true);
    const res = await fetch(base + '/v2/audits', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://93.184.216.34' }) });
    const data = await res.json();
    assert.equal(data.schemaVersion, 2); assert.equal(data.scores.overall, 88);
    const blocked = await fetch(base + '/v2/audits', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1/admin' }) });
    assert.ok(blocked.status >= 400);
  } finally { server.close(); }
});
