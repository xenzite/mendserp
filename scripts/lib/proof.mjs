// Mendserp deterministic proof / benchmark suite (v1.1).
//
// Golden fixtures (Next.js SSR, Astro, WordPress, SPA shell, ecommerce,
// local business) with frozen expectations in test/golden/expected.json.
// Each fixture is audited several times; the suite proves:
//   - score stability: every run produces the identical score and the
//     identical failed-check set (no randomness, no network, no clock)
//   - golden accuracy: score + failed-check set match the frozen file
//   - false positives: checks declared mustPass that fail anywhere
//   - false negatives: expected failures the engine no longer reports
//   - throughput: pages/sec across the fixture set
// Fixtures are synthetic and frozen on purpose: when this suite goes red,
// the engine changed — review the diff before touching expected.json.
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditSite } from './seo.mjs';

export const PROOF_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function loadGolden(root = PROOF_ROOT) {
  return JSON.parse(await readFile(join(root, 'test', 'golden', 'expected.json'), 'utf8'));
}

const failedIds = result => [...new Set([
  ...(result.pages || []).flatMap(p => p.checks.filter(c => c.status === 'fail').map(c => c.id)),
  ...(result.siteChecks || []).filter(c => c.status === 'fail').map(c => c.id),
])].sort();

export async function runProofSuite({ root = PROOF_ROOT, runs = 3 } = {}) {
  const golden = await loadGolden(root);
  const fixtures = [];
  let falsePositives = 0, falseNegatives = 0, totalPages = 0;
  const started = performance.now();
  for (const fx of golden.fixtures) {
    const scores = [], failedSets = [];
    let last = null;
    for (let i = 0; i < runs; i++) {
      last = await auditSite(join(root, fx.dir), { base: fx.base });
      scores.push(last.score);
      failedSets.push(failedIds(last).join(','));
    }
    totalPages += last.pageCount * runs;
    const failed = failedIds(last);
    const expectedFailed = [...fx.failedChecks].sort();
    const fp = [];
    for (const id of fx.mustPass || []) {
      const instances = [
        ...(last.pages || []).flatMap(p => p.checks.filter(c => c.id === id && c.status === 'fail')
          .map(c => ({ check: id, page: p.path, detail: c.detail }))),
        ...(last.siteChecks || []).filter(c => c.id === id && c.status === 'fail')
          .map(c => ({ check: id, page: '(site-wide)', detail: c.detail })),
      ];
      fp.push(...instances);
    }
    const fn = expectedFailed.filter(id => !failed.includes(id))
      .map(id => ({ check: id, detail: 'expected failure no longer reported' }));
    const unexpected = failed.filter(id => !expectedFailed.includes(id));
    falsePositives += fp.length;
    falseNegatives += fn.length;
    const stable = new Set(scores).size === 1 && new Set(failedSets).size === 1;
    fixtures.push({
      name: fx.name, kind: fx.kind, dir: fx.dir, base: fx.base,
      score: last.score, expectedScore: fx.score,
      pageCount: last.pageCount, expectedPageCount: fx.pageCount,
      failedChecks: failed, expectedFailedChecks: expectedFailed,
      unexpectedFailures: unexpected,
      falsePositives: fp, falseNegatives: fn,
      runs, scores, stable,
      ok: stable && last.score === fx.score && last.pageCount === fx.pageCount
        && JSON.stringify(failed) === JSON.stringify(expectedFailed) && fp.length === 0,
    });
  }
  const elapsedMs = performance.now() - started;
  return {
    ok: fixtures.every(f => f.ok),
    fixtures,
    summary: {
      fixtureCount: fixtures.length,
      runsPerFixture: runs,
      totalAudits: fixtures.length * runs,
      totalPages,
      falsePositives,
      falseNegatives,
      stableFixtures: fixtures.filter(f => f.stable).length,
      elapsedMs: Math.round(elapsedMs),
      pagesPerSecond: Math.round(totalPages / (elapsedMs / 1000)),
    },
  };
}

export function renderProofReport(proof) {
  const lines = [
    'Mendserp proof suite — deterministic golden fixtures (no network)',
    '',
    `${'Fixture'.padEnd(30)}${'Score'.padEnd(14)}${'Stable'.padEnd(9)}Failed checks (expected = actual)`,
  ];
  for (const f of proof.fixtures) {
    lines.push(
      `${`${f.name} (${f.kind})`.padEnd(30)}${`${f.score}/${f.expectedScore}`.padEnd(14)}`
      + `${(f.stable ? `yes ×${f.runs}` : 'NO').padEnd(9)}`
      + `${f.failedChecks.join(', ') || '(none)'}${f.ok ? '' : '  <-- MISMATCH'}`);
    for (const fp of f.falsePositives)
      lines.push(`  false positive: ${fp.check} on ${fp.page} — ${fp.detail}`);
    for (const fn of f.falseNegatives)
      lines.push(`  false negative: ${fn.check} — ${fn.detail}`);
    if (f.unexpectedFailures.length)
      lines.push(`  unexpected failures: ${f.unexpectedFailures.join(', ')}`);
  }
  const s = proof.summary;
  lines.push('',
    `Fixtures: ${s.fixtureCount} · audits: ${s.totalAudits} (${s.runsPerFixture} runs each) · pages: ${s.totalPages}`,
    `Score stability: ${s.stableFixtures}/${s.fixtureCount} fixtures identical across runs`,
    `False positives: ${s.falsePositives} · False negatives: ${s.falseNegatives}`,
    `Throughput: ${s.pagesPerSecond} pages/sec (${s.elapsedMs} ms total, in-process, no network)`,
    proof.ok ? 'PROOF: PASS — engine matches the golden expectations exactly.'
      : 'PROOF: FAIL — engine output differs from test/golden/expected.json. Review the diff before updating expectations.');
  return lines.join('\n');
}
