// Mendserp workflow outputs (v1.1): SARIF 2.1.0 for GitHub code scanning
// and a compact PR-comment Markdown summary. Pure functions over an audit
// result — the GitHub Action (action.yml) and `audit --sarif/--pr-comment`
// both render through here, so CI output is testable locally without GitHub.
//
// SARIF notes: one rule per check id, one result per failed check instance.
// Suppressed checks become results with a SARIF suppression (kind
// "external", justification = the written reason from mendserp.config.json)
// so code scanning shows them as dismissed-with-reason, not vanished.
// Locations use the page path (site audits) or the target (single page /
// URL); SARIF requires a uri, so URLs are kept as-is and local paths are
// made relative-looking (no leading slash, no drive/backslashes).

import { enrichIssueGuide } from './guide.mjs';

export const MENDSERP_VERSION = '2.1.0';

const LEVEL = { critical: 'error', high: 'error', medium: 'warning', low: 'note' };

function instances(result, target) {
  const out = [];
  if (result.site) {
    for (const pg of result.pages || [])
      for (const c of pg.checks || []) out.push({ check: c, page: pg.path, url: pg.url || null });
    for (const c of result.siteChecks || []) out.push({ check: c, page: '(site-wide)', url: null });
  } else {
    for (const c of result.checks || []) out.push({ check: c, page: target || 'page', url: null });
  }
  // Crawl + appended analyzer issues are findings too — surface them as
  // their own rules, with the same complete guide as core checks.
  for (const i of result.crawl?.issues || []) {
    enrichIssueGuide(i);
    out.push({ check: { ...i, status: 'fail', weight: 0, detail: i.problem, fix: i.exactSolution }, page: i.url, url: i.url });
  }
  for (const key of ['intel', 'logsAi', 'depth', 'keywords', 'suite']) {
    for (const i of result[key]?.issues || []) {
      enrichIssueGuide(i);
      out.push({ check: { ...i, status: 'fail', weight: 0, detail: i.problem, fix: i.exactSolution }, page: i.page || i.url || key, url: i.url || null });
    }
  }
  if (result.renderDiff?.issue) {
    const i = enrichIssueGuide(result.renderDiff.issue);
    out.push({ check: { ...i, status: 'fail', weight: 0, detail: i.problem, fix: i.exactSolution }, page: i.page, url: i.url || null });
  }
  for (const x of out) if (x.check.status === 'fail' || x.check.originalStatus === 'fail') enrichIssueGuide(x.check, { page: x.page });
  return out;
}

const sarifUri = page => {
  const p = String(page || 'page').replace(/\\/g, '/');
  if (/^https?:\/\//.test(p)) return p;
  return p.replace(/^\.\//, '').replace(/^\//, '') || 'page';
};

export function renderSarif(result, target, { toolVersion = MENDSERP_VERSION } = {}) {
  const all = instances(result, target);
  const rulesById = new Map();
  for (const { check: c } of all) {
    if (rulesById.has(c.id)) continue;
    rulesById.set(c.id, {
      id: c.id,
      name: c.id.replace(/(^|-)(\w)/g, (_, __, ch) => ch.toUpperCase()),
      shortDescription: { text: c.exactSolution || c.fix || c.id },
      fullDescription: { text: `Problem: ${c.problem || c.detail}\nWhy: ${c.why || ''}\nExact Solution: ${c.exactSolution || c.fix || ''}` },
      help: {
        text: [`Problem: ${c.problem || c.detail}`, `Why: ${c.why || ''}`,
          `Exact Solution: ${c.exactSolution || c.fix || ''}`,
          `A-to-Z beginner steps:\n${(c.beginnerSteps || []).map((s, n) => `${n + 1}. ${s}`).join('\n')}`,
          `Code example (${c.codeExample?.language || 'text'}):\n${c.codeExample?.code || c.solution || ''}`,
          `Verify: ${c.verify || ''}`].join('\n\n'),
        markdown: [`**Problem:** ${c.problem || c.detail}`, `**Why:** ${c.why || ''}`,
          `**Exact Solution:** ${c.exactSolution || c.fix || ''}`,
          `**A-to-Z beginner steps:**\n${(c.beginnerSteps || []).map((s, n) => `${n + 1}. ${s}`).join('\n')}`,
          '**Code example:**\n```' + (c.codeExample?.language || 'text') + '\n' + (c.codeExample?.code || c.solution || '') + '\n```',
          `**Verify:** ${c.verify || ''}`].join('\n\n'),
      },
      defaultConfiguration: { level: LEVEL[c.severity] || 'warning' },
      properties: { severity: c.severity || 'medium', weight: c.weight ?? 0, tags: ['seo', 'mendserp', ...(c.custom ? ['custom'] : [])] },
    });
  }
  const results = [];
  for (const { check: c, page } of all) {
    if (c.status === 'pass') continue;
    const r = {
      ruleId: c.id,
      level: LEVEL[c.severity] || 'warning',
      kind: 'fail',
      message: { text: `Problem: ${c.problem || c.detail} Why: ${c.why || ''} Exact Solution: ${c.exactSolution || c.fix || ''} Verify: ${c.verify || ''}` },
      locations: [{
        physicalLocation: {
          artifactLocation: { uri: sarifUri(page) },
          region: { startLine: 1 },
        },
        logicalLocations: [{ name: String(page), kind: 'resource' }],
      }],
      partialFingerprints: { 'mendserp/v1': `${c.id}@${page}` },
      properties: { weight: c.weight ?? 0, severity: c.severity || 'medium', evidence: c.evidence || c.detail, problem: c.problem || c.detail, why: c.why || '', exactSolution: c.exactSolution || c.fix || '', beginnerSteps: c.beginnerSteps || [], codeExample: c.codeExample || null, verify: c.verify || '', guide: c.guide || null },
    };
    if (c.status === 'suppressed')
      r.suppressions = [{ kind: 'external', status: 'accepted', justification: c.suppressedReason || 'Suppressed in mendserp.config.json' }];
    results.push(r);
  }
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: {
        driver: {
          name: 'Mendserp',
          version: toolVersion,
          semanticVersion: toolVersion,
          informationUri: 'https://github.com/xenzite/mendserp',
          rules: [...rulesById.values()].sort((a, b) => a.id.localeCompare(b.id)),
        },
      },
      automationDetails: { id: `mendserp/${sarifUri(target || 'audit')}` },
      results,
      properties: {
        score: result.score, target: target || null,
        pageCount: result.pageCount ?? 1,
        suppressed: all.filter(x => x.check.status === 'suppressed').length,
      },
    }],
  };
}

// Minimal structural validation so tests (and users) can sanity-check a
// SARIF file locally: required top-level shape, rules referenced exist,
// every result has a message and a location uri.
export function validateSarif(sarif) {
  const errors = [];
  if (!sarif || typeof sarif !== 'object') return ['SARIF must be a JSON object'];
  if (sarif.version !== '2.1.0') errors.push(`version must be "2.1.0", got ${JSON.stringify(sarif.version)}`);
  if (!Array.isArray(sarif.runs) || !sarif.runs.length) { errors.push('runs must be a non-empty array'); return errors; }
  sarif.runs.forEach((run, i) => {
    const driver = run?.tool?.driver;
    if (!driver?.name) errors.push(`runs[${i}].tool.driver.name is required`);
    const ruleIds = new Set((driver?.rules || []).map(r => r.id));
    if (!Array.isArray(run.results)) { errors.push(`runs[${i}].results must be an array`); return; }
    run.results.forEach((r, j) => {
      if (!r.ruleId) errors.push(`runs[${i}].results[${j}].ruleId is required`);
      else if (!ruleIds.has(r.ruleId)) errors.push(`runs[${i}].results[${j}] references unknown rule "${r.ruleId}"`);
      if (!r.message?.text) errors.push(`runs[${i}].results[${j}].message.text is required`);
      const uri = r.locations?.[0]?.physicalLocation?.artifactLocation?.uri;
      if (!uri) errors.push(`runs[${i}].results[${j}] needs locations[0].physicalLocation.artifactLocation.uri`);
      if (r.level && !['error', 'warning', 'note', 'none'].includes(r.level))
        errors.push(`runs[${i}].results[${j}].level "${r.level}" is not a SARIF level`);
    });
  });
  return errors;
}

// ---- PR comment ----------------------------------------------------------
// Compact, marker-tagged Markdown the Action posts (and updates in place by
// searching for the marker). Score + gate verdict + top fixes with proof
// (page + observed), never the full report — that stays in artifacts.
export const PR_COMMENT_MARKER = '<!-- mendserp-pr-comment -->';

const bar = pct => {
  const filled = Math.max(0, Math.min(20, Math.round((pct ?? 0) / 100 * 20)));
  return '█'.repeat(filled) + '░'.repeat(20 - filled) + ` ${pct}%`;
};

export function renderPrComment(result, target, { gate = null, baselineScore = null, maxFixes = null } = {}) {
  const all = instances(result, target);
  const failed = all.filter(x => x.check.status === 'fail');
  const suppressed = all.filter(x => x.check.status === 'suppressed');
  const critical = result.critical || [];
  const delta = baselineScore != null ? result.score - baselineScore
    : gate?.scoreDelta != null ? gate.scoreDelta : null;
  const verdict = gate
    ? (gate.ok ? '✅ CI gate passed' : `❌ CI gate failed — ${gate.reasons.join('; ')}`)
    : (critical.length ? '🔴 Critical issues found' : failed.length ? '⚠️ Issues found' : '✅ No issues found');
  const lines = [
    PR_COMMENT_MARKER,
    '## Mendserp SEO audit',
    '',
    `**Score: ${result.score}/100**${delta != null ? ` (${delta >= 0 ? '+' : ''}${delta} vs baseline)` : ''} · ${verdict}`,
    '',
    '```text',
    `${'Overall'.padEnd(10)}${bar(result.score)}`,
  ];
  if (result.readiness)
    for (const [k, v] of Object.entries(result.readiness))
      if (v != null) lines.push(`${k.padEnd(10)}${bar(v)}`);
  lines.push('```', '');
  lines.push(`Target: \`${target}\`${result.site ? ` · ${result.pageCount} page(s)` : ''} · ${failed.length} failed check(s)${suppressed.length ? ` · ${suppressed.length} suppressed (see report)` : ''}${result.ignoredPages?.length ? ` · ${result.ignoredPages.length} ignored page(s)` : ''}`);
  if (critical.length) {
    lines.push('', '### 🔴 Critical — fix first');
    for (const c of critical) lines.push(`- **${c.id}**${c.pages > 1 ? ` (${c.pages} pages)` : ''}: ${c.detail}`);
  }
  // Every grouped failed issue gets the complete guide in a collapsible
  // block — a score-only PR comment is exactly what users complained about.
  const grouped = new Map();
  for (const x of failed) {
    const c = enrichIssueGuide(x.check, { page: x.page });
    const cur = grouped.get(c.id) || { ...c, pages: 0, affectedPages: [] };
    cur.pages++; cur.affectedPages.push(x.page); grouped.set(c.id, cur);
  }
  const fixes = [...grouped.values()]
    .sort((a, b) => (b.weight || 0) - (a.weight || 0) || a.id.localeCompare(b.id))
    .slice(0, maxFixes == null ? undefined : maxFixes);
  if (fixes.length) {
    lines.push('', `### Issues — Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify (${fixes.length} grouped, ${failed.length} instances)`);
    fixes.forEach((c, i) => {
      lines.push('', `<details><summary>${i + 1}. <strong>${c.id}</strong>${c.pages > 1 ? ` (${c.pages} pages)` : ''} — ${c.exactSolution}</summary>`, '');
      lines.push(`- **Problem:** ${c.problem}`);
      lines.push(`- **Evidence:** ${c.evidence || c.detail} (affected pages: ${c.affectedPages.join(', ')})`);
      lines.push(`- **Why:** ${c.why}`);
      lines.push(`- **Exact Solution:** ${c.exactSolution}`);
      lines.push('- **Code example:**', '', '```' + (c.codeExample.language || 'text'), c.codeExample.code, '```');
      lines.push('- **A-to-Z beginner steps:**');
      c.beginnerSteps.forEach((s, n) => lines.push(`  ${n + 1}. ${s}`));
      lines.push(`- **Verify:** ${c.verify}`, '', '</details>');
    });
  } else if (!failed.length) {
    lines.push('', 'Nothing to fix. 🎉');
  }
  if (gate && !gate.ok && gate.regressions?.length) {
    lines.push('', '### Regressions vs baseline');
    for (const r of gate.regressions.slice(0, 10))
      lines.push(`- **${r.check}** on \`${r.page}\`: ${r.before?.observed || r.before?.status} → ${r.after?.observed || r.after?.status}`);
  }
  lines.push('', '_Full Markdown/HTML/JSON/SARIF reports are in the workflow artifacts. A score is a checklist result, not a ranking guarantee._');
  return lines.join('\n') + '\n';
}
