// Mendserp complete issue guide (v1.6).
//
// Contract: EVERY failed audit issue, in EVERY report format, carries
//   Problem -> Why -> Exact Solution -> A-to-Z beginner steps ->
//   Code example -> Verify
// Older analyzers already produced problem/why/solution/steps/verify, but
// some formats (CSV, clean JSON, SARIF, PR comment, client report) dropped
// fields, and short step lists assumed knowledge a beginner may not have.
// This normalizer is the single place that guarantees the full guide, so a
// new analyzer or renderer cannot silently ship a score-only finding.
//
// Honesty rules are unchanged: placeholders in [brackets] are the only
// parts a user must replace with real content; Mendserp never invents
// facts, ratings, prices, reviews, search volume or ranking promises.

const text = value => String(value ?? '').trim();

function looksLikeCode(value) {
  const s = text(value);
  if (!s) return false;
  return /^(<!--|<\/?[a-z][\s>]|<\?xml|\{|\[|#|\/\/|User-agent:|Sitemap:|Disallow:|Allow:|curl\s|node\s|python3?\s|Redirect\s|location\s|export\s|function\s|const\s|let\s|var\s|@media|[\w-]+\s*\{)/im.test(s)
    || /(<[a-z][^>]*>|"@context"|application\/ld\+json|=>|\$\{[^}]+\})/i.test(s)
    || s.split('\n').filter(line => /^\s*(<|#|\/\/|\{|\}|"[\w-]+":|[\w-]+:)/.test(line)).length >= 2;
}

function inferLanguage(issue, code) {
  const declared = text(issue.solutionLang || issue.codeExample?.language || issue.language);
  if (declared) return declared;
  const s = text(code);
  if (/^<\?xml|<urlset|<sitemapindex/i.test(s)) return 'xml';
  if (/^[{[]/.test(s) || /"@context"/.test(s)) return 'json';
  if (/^(#|\$|curl\s|node\s|python3?\s|Redirect\s|location\s)/im.test(s)) return 'bash';
  if (/<[a-z][\s>]/i.test(s)) return 'html';
  if (/^(User-agent|Sitemap|Disallow|Allow):/im.test(s)) return 'text';
  return 'text';
}

function codeExampleFor(issue, exactSolution) {
  const supplied = issue.codeExample;
  if (supplied && typeof supplied === 'object' && text(supplied.code)) {
    return { language: inferLanguage(issue, supplied.code), code: text(supplied.code) };
  }
  if (typeof supplied === 'string' && text(supplied)) {
    return { language: inferLanguage(issue, supplied), code: text(supplied) };
  }
  const solution = text(issue.solution);
  if (looksLikeCode(solution)) {
    return { language: inferLanguage(issue, solution), code: solution };
  }
  const page = text(issue.page || issue.url || issue.unit || '[affected page]');
  const id = text(issue.id || issue.check || 'seo-issue');
  // Some findings are content/workflow jobs, not a tag to paste. The code
  // example is then an explicit implementation template: it shows exactly
  // where the change belongs and what must be true, without inventing the
  // user's content or data.
  const code = [
    `<!-- Mendserp implementation template: ${id} -->`,
    `<!-- Affected page/unit: ${page} -->`,
    `<!-- Exact change to make: ${exactSolution.replace(/\s+/g, ' ')} -->`,
    '<!-- Replace every [bracketed placeholder] with your own real content/data. -->',
    '<!-- Do not publish invented facts, ratings, prices, reviews or metrics. -->',
  ].join('\n');
  return { language: 'html', code };
}

function exactSolutionFor(issue) {
  const supplied = text(issue.exactSolution);
  if (supplied) return supplied;
  const fix = text(issue.fix);
  const solution = text(issue.solution);
  if (fix && fix !== solution) return fix;
  if (solution && !looksLikeCode(solution)) return solution;
  if (solution) {
    return `Apply the code example below exactly as shown on ${text(issue.page || issue.url || 'the affected page')}, replacing only the [bracketed placeholders] with your own real values.`;
  }
  return fix || `Fix ${text(issue.id || 'this issue')} on ${text(issue.page || issue.url || 'the affected page')} using the evidence above.`;
}

function beginnerStepsFor(issue, exactSolution, verify) {
  const page = text(issue.page || issue.url || issue.unit || 'the affected page');
  const evidence = text(issue.evidence || issue.detail || issue.problem);
  const existing = (issue.beginnerSteps || issue.steps || [])
    .map(step => text(step)).filter(Boolean)
    // Idempotent: drop steps this normalizer generated on an earlier pass.
    .filter(step => !/^Start with the affected page\/unit:/.test(step)
      && !/^Work safely: use a branch, staging copy/.test(step)
      && !/^Understand the exact change before editing:/.test(step)
      && !/^Verify with Mendserp:/.test(step)
      && !/^Open the live page\/unit \(.+\) in a browser and confirm/.test(step));
  const steps = [
    `Start with the affected page/unit: ${page}. Confirm the evidence yourself${evidence ? `: ${evidence}` : ''}.`,
    'Work safely: use a branch, staging copy, CMS draft, or backup first. Do not experiment directly on the live page if you can avoid it.',
    `Understand the exact change before editing: ${exactSolution}`,
  ];
  for (const step of existing) {
    if (!steps.some(s => s.toLowerCase() === step.toLowerCase())) steps.push(step);
  }
  if (!steps.some(s => /\b(save|deploy|publish|upload|commit)\b/i.test(s))) {
    steps.push('Save the change, deploy/publish it, and clear any page/CDN cache so visitors and crawlers receive the new version.');
  }
  if (!steps.some(s => /\b(check|test|confirm|view source|reload|open)\b/i.test(s) && /live|page|browser|source|url/i.test(s))) {
    steps.push(`Open the live page/unit (${page}) in a browser and confirm the change is really there, not only in your editor or draft.`);
  }
  steps.push(`Verify with Mendserp: ${verify}`);
  return steps;
}

function verifyFor(issue) {
  const supplied = text(issue.verify);
  const id = text(issue.id || issue.check || 'this check');
  const expected = `Expected result: ${id} no longer appears as a failed issue for this page/unit, and the observed value has changed from the evidence above.`;
  if (!supplied) return `${expected} Re-run the same Mendserp audit/command you used to find it.`;
  return supplied.includes('Expected result:') ? supplied : `${supplied}\n${expected}`;
}

/**
 * Mutates and returns one issue/check with the complete guide fields.
 * Backwards-compatible aliases are kept: solution == code example text for
 * code-like solutions, steps == beginnerSteps, proof.exactChange ==
 * exactSolution. New code should read exactSolution, beginnerSteps and
 * codeExample.
 */
export function enrichIssueGuide(issue, context = {}) {
  if (!issue || typeof issue !== 'object') return issue;
  const page = text(issue.page || issue.url || context.page || context.url || context.target || 'page');
  issue.page = issue.page || page;
  issue.problem = text(issue.problem) || `${text(issue.id || issue.check || 'issue')}: ${text(issue.detail || issue.evidence || 'failed check')}`;
  issue.why = text(issue.why) || 'Fixing this helps search engines, AI assistants and visitors understand and trust the page.';
  issue.exactSolution = exactSolutionFor(issue);
  issue.codeExample = codeExampleFor(issue, issue.exactSolution);
  issue.codeExampleText = issue.codeExample.code;
  issue.solutionLang = issue.codeExample.language;
  // Keep the legacy `solution` field useful in every old renderer: it is
  // now always the copy-paste code/template, never a vague prose summary.
  issue.solution = issue.codeExample.code;
  issue.verify = verifyFor(issue);
  issue.beginnerSteps = beginnerStepsFor(issue, issue.exactSolution, issue.verify);
  issue.steps = issue.beginnerSteps;
  issue.guide = {
    problem: issue.problem,
    why: issue.why,
    exactSolution: issue.exactSolution,
    beginnerSteps: issue.beginnerSteps,
    codeExample: issue.codeExample,
    verify: issue.verify,
  };
  issue.proof = {
    ...(issue.proof || {}),
    page: issue.proof?.page || page,
    check: issue.proof?.check || issue.id || issue.check,
    severity: issue.proof?.severity || issue.severity,
    observed: issue.proof?.observed || issue.evidence || issue.detail || issue.problem,
    evidence: issue.proof?.evidence || issue.evidence || issue.detail || issue.problem,
    recommendation: issue.proof?.recommendation || issue.fix || issue.exactSolution,
    problem: issue.problem,
    why: issue.why,
    exactSolution: issue.exactSolution,
    exactChange: issue.codeExample.code,
    beginnerSteps: issue.beginnerSteps,
    steps: issue.beginnerSteps,
    codeExample: issue.codeExample,
    verify: issue.verify,
  };
  return issue;
}

export function enrichIssueGuides(issues, context = {}) {
  for (const issue of issues || []) enrichIssueGuide(issue, context);
  return issues || [];
}

/** True only when every required guide field is present and non-empty. */
export function hasCompleteGuide(issue) {
  return Boolean(
    text(issue?.problem)
    && text(issue?.why)
    && text(issue?.exactSolution)
    && Array.isArray(issue?.beginnerSteps) && issue.beginnerSteps.length >= 5
      && issue.beginnerSteps.every(step => text(step))
    && text(issue?.codeExample?.code)
    && text(issue?.verify),
  );
}
