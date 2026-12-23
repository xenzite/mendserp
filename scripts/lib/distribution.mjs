// Mendserp v1.3 "Distribution" features (original, zero dependencies).
//
//   #24 AI prompt spot-check (BYOK): ask real AI APIs a small set of
//       prompts and report whether the brand/domain appears. SAMPLE
//       labelled — a handful of prompts is not visibility tracking.
//       Keys come from environment variables only, are never stored,
//       printed, or put in URLs; dry-run is the default.
//   #29 plugin / extension API: community checks from local files
//       named in mendserp.config.json ("plugins": ["./my-checks.mjs"]).
//       Local files only — never remote code. A plugin runs with your
//       permissions: only load code you trust (docs/PLUGINS.md).
//   #30 team/client report: print/PDF-ready HTML with logo slot and a
//       job-numbered fix list (JOB-001…) a team can work through.
//   #32-35 Tier-D BYOK interfaces: Common Crawl (no key), OpenPageRank,
//       DataForSEO, generic rank tracking. Dry-run plans by default,
//       honest labels, no invented data — unconfigured means "not
//       fetched", never a made-up number.
import { enrichIssueGuide } from './guide.mjs';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { escapeHtml, progressBar, assertPublicUrl } from './seo.mjs';
import { depthHealth, normalizePath } from './depth.mjs';

export const DISTRIBUTION_VERSION = '1.3.0';
const sevRank = { critical: 0, high: 1, medium: 2, low: 3 };
const sortIssues = issues => issues.sort((a, b) =>
  sevRank[a.severity] - sevRank[b.severity] ||
  String(a.page).localeCompare(String(b.page)) || a.id.localeCompare(b.id));
function makeIssue(id, severity, page, problem, evidence, why, solution, steps, verify) {
  return enrichIssueGuide({ id, severity, page, unit: page, problem, evidence, why, solution, steps, verify,
    proof: { page, check: id, severity, observed: evidence, recommendation: problem,
      exactChange: solution, why, verify } });
}

// Fixed provider endpoints are allowlisted by exact https host instead
// of DNS SSRF checks (which break behind corporate/sandbox DNS proxies
// that answer with private-range addresses). User-supplied endpoints
// (rank tracking) still go through the full SSRF guard.
function assertProviderUrl(url, allowedHosts) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !allowedHosts.includes(u.hostname))
    throw new Error(`Refusing non-allowlisted provider URL: ${u.origin}`);
  return u;
}

const redact = s => String(s ?? '')
  .replace(/(sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}|pplx-[A-Za-z0-9_-]{8,}|Bearer\s+\S+|api[_-]?key["']?\s*[:=]\s*\S+)/gi, '[redacted]');

// ------------------------------------------------- #24 prompt spot-check
export const PROMPT_PROVIDERS = {
  openai: { label: 'OpenAI', env: 'OPENAI_API_KEY', defaultModel: 'gpt-4o-mini',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    note: 'Chat Completions API. The model answers from training + any browsing the model does; citations appear only when the model provides them.' },
  anthropic: { label: 'Anthropic Claude', env: 'ANTHROPIC_API_KEY', defaultModel: 'claude-3-5-haiku-latest',
    endpoint: 'https://api.anthropic.com/v1/messages',
    note: 'Messages API. Answers come from the model; treat as a sample of what Claude says, not live search.' },
  perplexity: { label: 'Perplexity', env: 'PERPLEXITY_API_KEY', defaultModel: 'sonar',
    endpoint: 'https://api.perplexity.ai/chat/completions',
    note: 'Sonar API with web search; responses usually include citations — the closest to an AI-search answer.' },
  gemini: { label: 'Google Gemini', env: 'GEMINI_API_KEY', defaultModel: 'gemini-2.0-flash',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    note: 'Gemini API. The key is sent in the x-goog-api-key header, never in the URL.' },
};
export function defaultPrompts({ brand, domain, topic = null }) {
  const t = topic || brand;
  return [
    `What is ${brand}?`,
    `Is ${brand} (${domain}) trustworthy?`,
    `What are the best alternatives to ${brand}?`,
    `Recommend a good ${t} website and explain why.`,
    `Where can I learn more about ${t}? List sources.`,
  ];
}
// Request descriptor WITHOUT any secret: header names only.
export function buildPromptRequest(provider, { prompt, model = null } = {}) {
  const def = PROMPT_PROVIDERS[provider];
  if (!def) throw new Error(`Unknown provider "${provider}" (use: ${Object.keys(PROMPT_PROVIDERS).join(', ')})`);
  const useModel = model || def.defaultModel;
  const url = def.endpoint.replace('{model}', encodeURIComponent(useModel));
  const headers = provider === 'anthropic'
    ? ['x-api-key: $' + def.env, 'anthropic-version: 2023-06-01', 'content-type: application/json']
    : provider === 'gemini'
      ? ['x-goog-api-key: $' + def.env, 'content-type: application/json']
      : ['authorization: Bearer $' + def.env, 'content-type: application/json'];
  const body = provider === 'anthropic'
    ? { model: useModel, max_tokens: 1024, messages: [{ role: 'user', content: prompt }] }
    : provider === 'gemini'
      ? { contents: [{ parts: [{ text: prompt }] }] }
      : { model: useModel, messages: [{ role: 'user', content: prompt }] };
  return { provider, model: useModel, method: 'POST', url, headers, body };
}
export function parsePromptResponse(provider, json) {
  if (!json || typeof json !== 'object') return { text: '', citations: [] };
  let text = '', citations = [];
  if (provider === 'anthropic') {
    text = (json.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  } else if (provider === 'gemini') {
    text = (json.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n');
    const chunks = json.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    citations = chunks.map(c => c.web?.uri).filter(Boolean);
  } else {
    text = json.choices?.[0]?.message?.content || '';
    citations = json.citations || json.choices?.[0]?.message?.citations || [];
  }
  const urlsInText = [...String(text).matchAll(/https?:\/\/[^\s)\]]+/g)].map(m => m[0]);
  return { text: String(text || ''), citations: [...new Set([...citations, ...urlsInText])] };
}
export function analyzePromptResults(results, { brand, domain }) {
  const issues = [];
  const brandLc = String(brand || '').toLowerCase();
  const domainLc = String(domain || '').toLowerCase().replace(/^www\./, '');
  const rows = results.map(r => {
    const text = r.text || '';
    const mentioned = brandLc ? text.toLowerCase().includes(brandLc) : false;
    const cited = (r.citations || []).some(c => c.toLowerCase().includes(domainLc)) ||
      text.toLowerCase().includes(domainLc);
    return { prompt: r.prompt, provider: r.provider, model: r.model,
      mentioned, cited, citations: r.citations || [], error: r.error || null,
      excerpt: text.replace(/\s+/g, ' ').slice(0, 220) };
  });
  const ok = rows.filter(r => !r.error);
  const mentionPct = ok.length ? Math.round(100 * ok.filter(r => r.mentioned).length / ok.length) : 0;
  const citedPct = ok.length ? Math.round(100 * ok.filter(r => r.cited).length / ok.length) : 0;
  for (const r of rows) {
    if (r.error)
      issues.push(makeIssue('prompt-provider-error', 'medium', r.prompt,
        `${r.provider} request failed`, redact(r.error),
        'A failed sample tells you nothing about visibility — fix the key/model/quota and re-run.',
        'Check the env key name, model name and account quota for this provider. The key itself is never printed by Mendserp.',
        ['Verify the environment variable is set (name only).', 'Check model availability on your account.', 'Re-run with --live.'],
        'Re-run: mendserp intel prompts … --live'));
    else if (!r.mentioned)
      issues.push(makeIssue('prompt-brand-absent', 'medium', r.prompt,
        `Brand not mentioned for: "${r.prompt}"`,
        `${r.provider}/${r.model} answered without naming ${brand}. Excerpt: "${r.excerpt}"`,
        'AI answers recommend brands they can identify from the web. Absence usually means thin entity signals: no clear about page, schema, or third-party mentions.',
        'Strengthen entity signals: Organization schema with sameAs, a clear About page stating what/who/where, llms.txt, and honest third-party listings/reviews. Then re-sample.',
        ['Add/complete Organization schema + sameAs.', 'Publish a clear About page.', 'Generate llms.txt (intel llms --write).', 'Re-run the same prompts in a few weeks.'],
        'Same prompt set, same provider — compare mention % (sample, not a ranking)'));
    else if (!r.cited)
      issues.push(makeIssue('prompt-domain-not-cited', 'low', r.prompt,
        `Brand mentioned but ${domain} not cited for: "${r.prompt}"`,
        `Citations seen: ${r.citations.slice(0, 5).join(', ') || 'none'}`,
        'Mentions without citations send no traffic and can carry wrong facts from other sources.',
        'Make key pages citable: direct answers, dated facts, author info, schema — see intel citability.',
        ['Run intel citability on the site.', 'Fix the top gaps.', 'Re-sample.'],
        'Re-run the prompt set; watch cited %'));
  }
  return {
    kind: 'prompts', title: 'AI prompt spot-check — SAMPLE (#24, BYOK)',
    health: Math.round((mentionPct + citedPct) / 2),
    summary: {
      label: 'SAMPLE — a handful of prompts on one day; not visibility tracking, not a ranking',
      brand, domain, samples: rows.length, 'successful samples': ok.length,
      'brand mentionedPct': mentionPct, 'domain citedPct': citedPct,
      'healthPct': Math.round((mentionPct + citedPct) / 2),
    },
    tables: [{ title: 'Prompt samples', headers: ['Prompt', 'Provider/model', 'Brand?', 'Domain cited?', 'Citations'],
      rows: rows.map(r => [r.prompt, `${r.provider}/${r.model}`, r.error ? 'error' : r.mentioned ? 'yes' : 'no',
        r.error ? '—' : r.cited ? 'yes' : 'no', r.citations.slice(0, 3).join(' ') || '—']) }],
    issues: sortIssues(issues), rows,
  };
}
// Dry-run by default. Live only with dryRun:false AND the env key set.
// fetchImpl is injectable so tests mock the provider — no real keys in
// tests, ever. The key goes in a header, never a URL, never a report.
export async function runPromptSpotCheck({ brand, domain, prompts, provider = 'openai',
  model = null, env = process.env, fetchImpl = globalThis.fetch, dryRun = true, cap = 20 } = {}) {
  const def = PROMPT_PROVIDERS[provider];
  if (!def) throw new Error(`Unknown provider "${provider}" (use: ${Object.keys(PROMPT_PROVIDERS).join(', ')})`);
  const list = (prompts && prompts.length ? prompts : defaultPrompts({ brand, domain })).slice(0, cap);
  const plan = list.map(prompt => buildPromptRequest(provider, { prompt, model }));
  if (dryRun) {
    return {
      kind: 'prompts', title: 'AI prompt spot-check — DRY RUN plan (#24, BYOK)',
      health: 100,
      summary: {
        label: 'DRY RUN — nothing was sent, no data fetched, no cost incurred',
        provider: `${def.label} (${provider})`, model: plan[0]?.model,
        'key environment variable': def.env,
        'key configured': env[def.env] ? 'yes (value never shown)' : `no — set ${def.env} to run live`,
        prompts: list.length, note: def.note,
        'run live': `mendserp intel prompts --brand "${brand}" --domain ${domain} --provider ${provider} --live`,
      },
      tables: [{ title: 'Planned requests (secrets shown as env names only)',
        headers: ['Prompt', 'Method', 'URL', 'Headers'],
        rows: plan.map(p => [p.body.messages?.[0]?.content || p.body.contents?.[0]?.parts?.[0]?.text || '',
          p.method, p.url, p.headers.join('; ')]) }],
      issues: [], plan, dryRun: true,
    };
  }
  const key = env[def.env];
  if (!key) throw new Error(`--live needs your own key in the ${def.env} environment variable (BYOK). ` +
    'Mendserp ships no key, stores none, and never prints it. Without --live this command is a dry-run plan.');
  const results = [];
  for (const req of plan) {
    assertProviderUrl(req.url, ['api.openai.com', 'api.anthropic.com', 'api.perplexity.ai', 'generativelanguage.googleapis.com']);
    const headers = { 'content-type': 'application/json' };
    if (provider === 'anthropic') { headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01'; }
    else if (provider === 'gemini') headers['x-goog-api-key'] = key;
    else headers.authorization = `Bearer ${key}`;
    try {
      const res = await fetchImpl(req.url, { method: 'POST', headers, body: JSON.stringify(req.body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${redact(JSON.stringify(json || {}).slice(0, 200))}`);
      const parsed = parsePromptResponse(provider, json);
      results.push({ prompt: req.body.messages?.[0]?.content || req.body.contents?.[0]?.parts?.[0]?.text,
        provider, model: req.model, ...parsed });
    } catch (e) {
      results.push({ prompt: req.body.messages?.[0]?.content || '', provider, model: req.model,
        text: '', citations: [], error: redact(e.message) });
    }
  }
  const result = analyzePromptResults(results, { brand, domain });
  result.summary['sampled at'] = new Date().toISOString();
  return result;
}

// ------------------------------------------------------ #29 plugins
export function validatePluginModule(mod, source = '(plugin)') {
  const errors = [];
  const plugin = mod?.default || mod;
  if (!plugin || typeof plugin !== 'object')
    return { plugin: null, errors: [`${source}: default export must be an object { name, checks: [...] }`] };
  if (typeof plugin.name !== 'string' || !plugin.name.trim())
    errors.push(`${source}: plugin needs a "name" string`);
  if (!Array.isArray(plugin.checks) || !plugin.checks.length)
    errors.push(`${source}: plugin needs a non-empty "checks" array`);
  const seen = new Set();
  for (const check of plugin.checks || []) {
    if (!check || typeof check.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(check.id))
      errors.push(`${source}: every check needs an id (lowercase letters/digits/hyphens)`);
    else if (seen.has(check.id)) errors.push(`${source}: duplicate check id "${check.id}"`);
    else seen.add(check.id);
    if (typeof check?.description !== 'string' || !check.description.trim())
      errors.push(`${source}: check "${check?.id || '?'}" needs a "description"`);
    if (typeof check?.run !== 'function')
      errors.push(`${source}: check "${check?.id || '?'}" needs a run(page) function`);
    if (check?.severity && !['critical', 'high', 'medium', 'low'].includes(check.severity))
      errors.push(`${source}: check "${check.id}" severity must be critical|high|medium|low`);
  }
  return { plugin: errors.length ? null : {
    name: plugin.name.trim(), version: plugin.version || null,
    description: plugin.description || null, checks: plugin.checks, source }, errors };
}
// Local files only. Remote URLs and bare package names are refused so a
// config file can never pull code off the network.
export async function loadPlugins(paths = [], { baseDir = process.cwd() } = {}) {
  const plugins = [], errors = [];
  for (const p of paths) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(p) || (!p.startsWith('.') && !p.startsWith('/'))) {
      errors.push(`plugin "${p}": only local file paths are allowed (./my-checks.mjs) — remote or package plugins are refused`);
      continue;
    }
    if (!/\.(mjs|js)$/i.test(p)) {
      errors.push(`plugin "${p}": must be a .mjs or .js file`);
      continue;
    }
    const abs = resolve(baseDir, p);
    try {
      const mod = await import(pathToFileURL(abs).href);
      const { plugin, errors: errs } = validatePluginModule(mod, p);
      if (errs.length) errors.push(...errs);
      else plugins.push(plugin);
    } catch (e) {
      errors.push(`plugin "${p}": could not load (${e.message})`);
    }
  }
  return { plugins, errors };
}
const pageContext = pg => ({
  url: pg.url, title: pg.title || null, description: pg.description || null,
  canonical: pg.canonical || null, lang: pg.lang || null, h1: pg.h1 || [],
  headings: pg.headings || [], text: pg.text || '', wordCount: pg.wordCount || 0,
  anchors: pg.anchors || [], images: pg.images || [], schemaTypes: pg.schemaTypes || [],
  jsonLd: pg.jsonLd || [], html: pg.html || '',
});
export async function runPluginChecks(plugins, pages, { timeoutMs = 5000 } = {}) {
  const issues = [], rows = [];
  for (const plugin of plugins) {
    for (const check of plugin.checks) {
      let passed = 0, failed = 0, errored = 0;
      for (const pg of pages) {
        let outcome;
        try {
          let timer;
          try {
            outcome = await Promise.race([
              Promise.resolve(check.run(pageContext(pg))),
              new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs); }),
            ]);
          } finally { clearTimeout(timer); }
        } catch (e) {
          errored++;
          issues.push(makeIssue(`plugin-${check.id}-error`, 'medium', pg.url,
            `Plugin check "${check.id}" (${plugin.name}) threw an error`,
            redact(e.message),
            'A crashing community check must not crash the audit; the page result is unknown, not passed.',
            'Fix the plugin check (see docs/PLUGINS.md for the page context shape), or remove it from mendserp.config.json.',
            ['Reproduce with the page above.', 'Guard against missing fields (title/description can be null).', 'Re-run intel plugins.'],
            'mendserp intel plugins <dir> runs with no plugin errors'));
          continue;
        }
        const norm = outcome === true ? { status: 'pass' }
          : outcome === false ? { status: 'fail' }
          : outcome && typeof outcome === 'object' ? outcome
          : { status: outcome ? 'pass' : 'fail' };
        if (norm.status === 'pass') { passed++; continue; }
        if (norm.status === 'skip') continue;
        failed++;
        issues.push(makeIssue(check.id, norm.severity || check.severity || 'medium', pg.url,
          norm.problem || check.description,
          norm.evidence || norm.detail || `Plugin ${plugin.name} check ${check.id} failed on ${pg.url}`,
          norm.why || check.why || 'Community check from your project config (see docs/PLUGINS.md).',
          norm.solution || norm.fix || check.fix || 'MANUAL: see the plugin documentation for this check.',
          norm.steps || check.steps || ['Apply the plugin guidance.', 'Re-run the audit.'],
          norm.verify || 'mendserp intel plugins <dir> — this check passes'));
      }
      rows.push([plugin.name, check.id, check.description, passed, failed, errored,
        passed + failed ? Math.round(100 * passed / (passed + failed)) + '%' : '—']);
    }
  }
  return {
    kind: 'plugins', title: 'Community plugin checks (#29)',
    health: depthHealth(issues),
    summary: { plugins: plugins.map(p => p.name).join(', ') || 'none',
      checks: rows.length, pages: pages.length, issues: issues.length,
      'healthPct': depthHealth(issues),
      trust: 'Plugins are local code from your config and run with your permissions — only load code you trust.' },
    tables: [{ title: 'Plugin check results', headers: ['Plugin', 'Check', 'Description', 'Pass', 'Fail', 'Error', 'Pass rate'], rows }],
    issues: sortIssues(issues),
  };
}

// ------------------------------------------------- #30 client report
export function jobList(result) {
  const sevOf = c => c.severity || (c.weight >= 6 ? 'high' : c.weight >= 3 ? 'medium' : 'low');
  const grouped = new Map();
  const add = (raw, page) => {
    if (!raw || (raw.status && raw.status !== 'fail' && raw.originalStatus !== 'fail')) return;
    const c = enrichIssueGuide({ ...raw }, { page: page || raw.page || raw.url });
    const cur = grouped.get(c.id) || { ...c, pages: 0, affectedPages: [] };
    cur.pages += raw.pages && page === '(grouped)' ? raw.pages : 1;
    cur.affectedPages.push(...(raw.affectedPages || [page || raw.page || raw.url || '(site-wide)']));
    grouped.set(c.id, cur);
  };
  if (result.site) {
    for (const pg of result.pages || []) for (const c of pg.checks || []) add(c, pg.path);
    for (const c of result.siteChecks || []) add(c, '(site-wide)');
  } else for (const c of result.checks || []) add(c, result.target || 'page');
  for (const i of result.crawl?.issues || []) add(i, i.url);
  for (const key of ['intel', 'logsAi', 'depth', 'keywords', 'suite'])
    for (const i of result[key]?.issues || []) add(i, i.page || i.url || key);
  if (result.renderDiff?.issue) add(result.renderDiff.issue, result.renderDiff.issue.page);
  if (!grouped.size) for (const c of result.topFixes || []) add(c, '(grouped)');
  const fixes = [...grouped.values()];
  fixes.sort((a, b) => sevRank[sevOf(a)] - sevRank[sevOf(b)] || (b.weight || 0) - (a.weight || 0) || a.id.localeCompare(b.id));
  return fixes.map((c, i) => ({
    job: `JOB-${String(i + 1).padStart(3, '0')}`,
    id: c.id, severity: sevOf(c), pages: c.pages || 1, affectedPages: c.affectedPages,
    problem: c.problem, why: c.why, exactSolution: c.exactSolution,
    solution: c.solution, codeExample: c.codeExample,
    beginnerSteps: c.beginnerSteps, steps: c.beginnerSteps, verify: c.verify,
    guide: c.guide, impact: c.impact || 'medium', effort: c.effort || 'manual',
    evidence: c.evidence || c.detail || '',
  }));
}
export function renderClientReport(result, { target = '', client = null, logo = null,
  preparedBy = null, date = null, footer = null } = {}) {
  const jobs = jobList(result);
  const when = date || new Date().toISOString().slice(0, 10);
  const clientName = client || 'Client';
  const logoHtml = logo
    ? `<img class="logo" src="${escapeHtml(logo)}" alt="${escapeHtml(clientName)} logo">`
    : `<div class="logo-placeholder">Your logo here<br><small>Set "report": { "logo": "https://…/logo.png", "client": "Name" } in mendserp.config.json</small></div>`;
  const bar = (label, v) => v == null ? '' :
    `<tr><td>${escapeHtml(label)}</td><td><strong>${v}%</strong></td><td class="barcell"><div class="bar"><i style="width:${v}%"></i></div></td></tr>`;
  const readiness = Object.entries(result.readiness || {}).map(([k, v]) => bar(k, v)).join('');
  const engines = Object.entries(result.engines || {}).map(([k, v]) => bar(k, v)).join('');
  const jobRows = jobs.map(j => `<tr>
    <td class="job">${j.job}</td><td>${escapeHtml(j.severity)}</td>
    <td><strong>${escapeHtml(j.id)}</strong><br>${escapeHtml(j.problem)}</td>
    <td>${j.pages}</td><td>${escapeHtml(j.impact)} / ${escapeHtml(j.effort)}</td>
    <td class="check">☐</td></tr>`).join('');
  const jobDetail = jobs.map(j => `<section class="jobcard">
    <h3>${j.job} — ${escapeHtml(j.id)} <span class="sev sev-${escapeHtml(j.severity)}">${escapeHtml(j.severity)}</span></h3>
    <p><strong>Problem:</strong> ${escapeHtml(j.problem)}<br>
    ${j.evidence ? `<span class="muted">Evidence: ${escapeHtml(j.evidence)}</span><br>` : ''}
    <strong>Why:</strong> ${escapeHtml(j.why)}<br><strong>Exact Solution:</strong> ${escapeHtml(j.exactSolution)}<br><span class="muted">Affected pages: ${escapeHtml((j.affectedPages || []).join(', '))}</span></p>
    <strong>Code example</strong><pre><code>${escapeHtml(j.codeExample.code)}</code></pre>
    <strong>A-to-Z beginner steps</strong><ol>${j.beginnerSteps.map(s => `<li>${escapeHtml(String(s).replace(/`/g, ''))}</li>`).join('')}</ol>
    <p><strong>Verify:</strong> ${escapeHtml(j.verify)}<br>
    <span class="muted">Owner: ____________ &nbsp; Done: ☐ &nbsp; Date: ____________</span></p></section>`).join('');
  const critical = (result.critical || []).length
    ? `<div class="critical"><h2>Critical warnings — fix first</h2><ul>${
      result.critical.map(c => `<li><strong>${escapeHtml(c.id)}</strong>: ${escapeHtml(c.detail)}</li>`).join('')}</ul></div>` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEO report — ${escapeHtml(clientName)}</title>
<style>
@page{size:A4;margin:18mm 16mm}
body{font-family:system-ui,-apple-system,sans-serif;color:#1c1830;margin:0 auto;max-width:900px;padding:32px 24px;line-height:1.5}
.cover{text-align:center;padding:48px 0 32px;border-bottom:3px solid #3d0185}
.logo{max-height:90px;max-width:320px}
.logo-placeholder{border:2px dashed #6d5bd0;border-radius:12px;padding:28px;color:#6d5bd0;display:inline-block}
h1{color:#1e023f;margin:18px 0 4px}h2{color:#32016e;margin-top:36px}h3{color:#32016e}
.score{font-size:64px;font-weight:800;color:#3d0185;line-height:1}
.muted{opacity:.72;font-size:14px}
table{border-collapse:collapse;width:100%;margin:12px 0}
td,th{border:1px solid #d9d2f5;padding:7px 9px;text-align:left;font-size:14px;vertical-align:top}
th{background:#f1edff}
.bar{height:12px;background:#e6e0ff;border-radius:6px;overflow:hidden;min-width:160px}
.bar i{display:block;height:100%;background:#6d5bd0}
.barcell{width:45%}
.job{font-weight:700;white-space:nowrap}.check{font-size:20px;text-align:center}
.jobcard{border:1px solid #d9d2f5;border-radius:12px;padding:16px 18px;margin:14px 0;page-break-inside:avoid}
pre{overflow:auto;background:#f6f3ff;padding:10px;border-radius:8px;white-space:pre-wrap}
.sev{font-size:12px;text-transform:uppercase;padding:2px 8px;border-radius:99px;background:#eee}
.sev-critical{background:#fee2e2}.sev-high{background:#ffedd5}.sev-medium{background:#fef9c3}.sev-low{background:#e0e7ff}
.critical{border:2px solid #dc2626;border-radius:12px;padding:8px 18px;margin:20px 0}
footer{margin-top:48px;border-top:1px solid #d9d2f5;padding-top:14px}
@media print{body{padding:0}.jobcard{break-inside:avoid}h2{break-after:avoid}}
</style></head><body>
<header class="cover">${logoHtml}
<h1>SEO Audit Report</h1>
<p>Prepared for <strong>${escapeHtml(clientName)}</strong>${target ? ` · <code>${escapeHtml(target)}</code>` : ''}<br>
<span class="muted">${preparedBy ? `Prepared by ${escapeHtml(preparedBy)} · ` : ''}${escapeHtml(when)}</span></p>
<div class="score">${result.score}<small style="font-size:24px">/100</small></div>
<p class="muted">Site score across ${result.pageCount || 1} page(s) · ${jobs.length} job(s) in the fix list below</p>
<div class="bar" role="img" aria-label="Score ${result.score} percent"><i style="width:${result.score}%"></i></div>
</header>
${critical}
<h2>Executive summary</h2>
<p>The site scores <strong>${result.score}/100</strong> on Mendserp's published checklist
(weights in docs/SCORING.md). ${(result.critical || []).length
  ? 'Critical warnings above can hide pages from search entirely — they outrank everything else.'
  : 'No critical blockers were found.'}
The job list below is ordered by severity; each job has the exact solution, beginner steps,
and a verify step. Tick jobs off as they ship, then re-audit to prove the score moved.</p>
${readiness ? `<h2>Readiness</h2><table><tbody>${readiness}</tbody></table>` : ''}
${engines ? `<h2>Per-engine readiness</h2><table><tbody>${engines}</tbody></table>
<p class="muted">On-page signals only — no score guarantees a top position on any engine.</p>` : ''}
<h2>Job list (${jobs.length})</h2>
<table><thead><tr><th>Job</th><th>Severity</th><th>Fix</th><th>Pages</th><th>Impact / effort</th><th>Done</th></tr></thead>
<tbody>${jobRows || '<tr><td colspan="6">Nothing to fix. 🎉</td></tr>'}</tbody></table>
<h2>Job details — Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify</h2>
${jobDetail || '<p>No jobs. 🎉</p>'}
<footer><p class="muted">${escapeHtml(footer || 'Generated by Mendserp — open-source SEO audit that fixes itself (github.com/xenzite/mendserp).')}
A score is a checklist result, not a ranking guarantee. Print this page or Save as PDF from your browser for a client-ready document.</p></footer>
</body></html>\n`;
}
export function renderClientMarkdown(result, { target = '', client = null, preparedBy = null, date = null } = {}) {
  const jobs = jobList(result);
  const when = date || new Date().toISOString().slice(0, 10);
  return `# SEO Audit Report — ${client || 'Client'}\n\n` +
    `Target: \`${target}\` · ${preparedBy ? `Prepared by ${preparedBy} · ` : ''}${when}\n\n` +
    `## Visual summary\n\n\`\`\`text\n${'Overall score'.padEnd(22)} ${progressBar(result.score)}\n` +
    Object.entries(result.readiness || {}).filter(([, v]) => v != null)
      .map(([k, v]) => `${k.padEnd(22).slice(0, 22)} ${progressBar(v)}`).join('\n') +
    `\n\`\`\`\n\n## Job list (${jobs.length})\n\n| Job | Severity | Fix | Pages | Done |\n|---|---|---|---|---|\n` +
    jobs.map(j => `| ${j.job} | ${j.severity} | ${j.id} — ${j.problem.replace(/\|/g, '\\|')} | ${j.pages} | ☐ |`).join('\n') +
    `\n\n## Job details — Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify\n\n` +
    jobs.map(j => `### ${j.job} — ${j.id}\n\n- **Problem:** ${j.problem}\n- **Evidence:** ${j.evidence} (affected pages: ${(j.affectedPages || []).join(', ')})\n- **Why:** ${j.why}\n- **Exact Solution:** ${j.exactSolution}\n- **Code example:**\n\n\`\`\`${j.codeExample.language}\n${j.codeExample.code}\n\`\`\`\n- **A-to-Z beginner steps:**\n${j.beginnerSteps.map((s, n) => `  ${n + 1}. ${s}`).join('\n')}\n- **Verify:** ${j.verify}`).join('\n\n') +
    `\n\n_Generated by Mendserp. A score is a checklist result, not a ranking guarantee. ` +
    `Use --client-report report.html for the print/PDF-ready version with logo._\n`;
}

// ------------------------------------------- #32-35 Tier-D BYOK stubs
// Interfaces, not data. Every provider is dry-run by default; live runs
// need the user's own key in env (Common Crawl needs none) plus an
// explicit --live. Results are labelled with source + fetch time, and
// missing fields stay null — Mendserp never fills in a number.
export const BYOK_PROVIDERS = {
  commoncrawl: { label: 'Common Crawl index', env: null, keyRequired: false,
    endpoint: 'https://index.commoncrawl.org/collinfo.json',
    cost: 'Free public index. Be polite: one domain query per run, results capped.',
    limits: 'Shows whether/how often Common Crawl captured the domain — a crawl-presence signal, not backlinks or authority.' },
  openpagerank: { label: 'OpenPageRank', env: 'MENDSERP_OPENPAGERANK_KEY', keyRequired: true,
    endpoint: 'https://openpagerank.com/api/v1.0/getPageRank',
    cost: 'Free tier with your own API key (openpagerank.com).',
    limits: 'A third-party 0-10 domain score from their link graph. Not Google PageRank (retired publicly in 2016) and not a ranking guarantee.' },
  dataforseo: { label: 'DataForSEO SERP', env: 'MENDSERP_DATAFORSEO_LOGIN + MENDSERP_DATAFORSEO_PASSWORD', keyRequired: true,
    endpoint: 'https://api.dataforseo.com/v3/serp/google/organic/live/advanced',
    cost: 'PAID per request on your DataForSEO account. Dry-run shows the exact request before you spend anything.',
    limits: 'Live SERP snapshot for the keywords/location you choose. One snapshot is not rank tracking; positions move by location, device and time.' },
  rank: { label: 'Rank tracking (generic interface)', env: 'MENDSERP_RANK_API_KEY + MENDSERP_RANK_API_URL', keyRequired: true,
    endpoint: '(your provider endpoint, https, from MENDSERP_RANK_API_URL)',
    cost: 'Depends on your provider. Mendserp ships no rank database and no key.',
    limits: 'Interface only: POST {domain, keywords} with Bearer key, expects {results:[{keyword,position,url}]}. If your provider differs, adapt via a plugin (docs/PLUGINS.md).' },
};
export function buildProviderPlan(provider, { domain, keywords = [], env = process.env } = {}) {
  const def = BYOK_PROVIDERS[provider];
  if (!def) throw new Error(`Unknown provider "${provider}" (use: ${Object.keys(BYOK_PROVIDERS).join(', ')})`);
  const configured = provider === 'commoncrawl' ? true
    : provider === 'dataforseo' ? !!(env.MENDSERP_DATAFORSEO_LOGIN && env.MENDSERP_DATAFORSEO_PASSWORD)
    : provider === 'rank' ? !!(env.MENDSERP_RANK_API_KEY && env.MENDSERP_RANK_API_URL)
    : !!env[def.env];
  const request = provider === 'commoncrawl'
    ? { method: 'GET', url: `${def.endpoint} then https://index.commoncrawl.org/{latest-index}/index?url=${domain}&output=json`,
        headers: ['(none — public index)'] }
    : provider === 'openpagerank'
      ? { method: 'GET', url: `${def.endpoint}?domains[]=${domain}`, headers: [`API-OPR: $${def.env}`] }
      : provider === 'dataforseo'
        ? { method: 'POST', url: def.endpoint,
            headers: ['authorization: Basic base64($MENDSERP_DATAFORSEO_LOGIN:$MENDSERP_DATAFORSEO_PASSWORD)', 'content-type: application/json'],
            body: keywords.length ? keywords.map(keyword => ({ keyword, location_code: 2840, language_code: 'en' }))
              : [{ keyword: '(your --keyword)', location_code: 2840, language_code: 'en' }] }
        : { method: 'POST', url: env.MENDSERP_RANK_API_URL || def.endpoint,
            headers: ['authorization: Bearer $MENDSERP_RANK_API_KEY', 'content-type: application/json'],
            body: { domain, keywords } };
  return { provider, label: def.label, domain, keywords, configured,
    keyRequired: def.keyRequired, env: def.env, cost: def.cost, limits: def.limits, request };
}
function byokResult(provider, domain, summary, tables, issues = []) {
  return { kind: `byok-${provider}`, title: `${BYOK_PROVIDERS[provider].label} — BYOK (#32-35)`,
    health: depthHealth(issues),
    summary: { domain, ...summary, 'healthPct': depthHealth(issues) },
    tables, issues: sortIssues(issues) };
}
export async function runByokProvider(provider, { domain, keywords = [], env = process.env,
  fetchImpl = globalThis.fetch, dryRun = true } = {}) {
  const plan = buildProviderPlan(provider, { domain, keywords, env });
  if (dryRun) {
    return byokResult(provider, domain, {
      label: 'DRY RUN — no request sent, no data fetched, no cost incurred',
      provider: plan.label,
      'key required': plan.keyRequired ? `yes — ${plan.env}` : 'no (public index)',
      configured: plan.configured ? 'yes (values never shown)' : 'no',
      cost: plan.cost, limits: plan.limits,
      'run live': `mendserp intel byok ${provider} ${domain}${keywords.length ? ' --keyword "' + keywords[0] + '"' : ''} --live`,
    }, [{ title: 'Planned request (secrets shown as env names only)',
      headers: ['Method', 'URL', 'Headers', 'Body'],
      rows: [[plan.request.method, plan.request.url, plan.request.headers.join('; '),
        plan.request.body ? JSON.stringify(plan.request.body) : '—']] }]);
  }
  if (!plan.configured)
    throw new Error(`--live needs your own credentials in ${plan.env} (BYOK). ` +
      'Mendserp ships no key and stores none. Without --live this is a dry-run plan.');
  const fetchedAt = new Date().toISOString();
  const domainLc = String(domain).toLowerCase().replace(/^www\./, '');
  if (provider === 'commoncrawl') {
    const collRes = await fetchImpl('https://index.commoncrawl.org/collinfo.json');
    if (!collRes.ok) throw new Error(`Common Crawl collinfo HTTP ${collRes.status}`);
    const collections = await collRes.json();
    const latest = collections?.[0];
    if (!latest?.id) throw new Error('Common Crawl returned no index collections');
    const q = `https://index.commoncrawl.org/${latest.id}/index?url=${encodeURIComponent(domain)}&output=json`;
    assertProviderUrl(q, ['index.commoncrawl.org']);
    const res = await fetchImpl(q);
    const text = res.ok ? await res.text() : '';
    const captures = text.trim() ? text.trim().split('\n').map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : [];
    return byokResult(provider, domain, {
      label: `LIVE sample from Common Crawl index ${latest.id}, fetched ${fetchedAt}`,
      captures: captures.length, limits: plan.limits,
      verdict: captures.length ? 'domain present in the latest Common Crawl index'
        : 'no captures in the latest index — new/small sites often appear in later crawls; this is not a quality judgement',
    }, [{ title: 'Sample captures (first 20)', headers: ['URL', 'Timestamp', 'Status', 'MIME'],
      rows: captures.slice(0, 20).map(c => [c.url, c.timestamp, c.status, c.mime]) }]);
  }
  if (provider === 'openpagerank') {
    const url = `https://openpagerank.com/api/v1.0/getPageRank?domains[]=${encodeURIComponent(domain)}`;
    assertProviderUrl(url, ['openpagerank.com']);
    const res = await fetchImpl(url, { headers: { 'API-OPR': env.MENDSERP_OPENPAGERANK_KEY } });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`OpenPageRank HTTP ${res.status}: ${redact(JSON.stringify(json || {}).slice(0, 160))}`);
    const row = json?.response?.[0] || {};
    return byokResult(provider, domain, {
      label: `LIVE from OpenPageRank with your key, fetched ${fetchedAt}`,
      'page rank (0-10, their scale)': row.page_rank_decimal ?? null,
      'rank (global position)': row.rank ?? null,
      limits: plan.limits,
    }, [{ title: 'OpenPageRank response', headers: ['Domain', 'Page rank', 'Global rank', 'Status'],
      rows: [[row.domain || domain, row.page_rank_decimal ?? 'not returned', row.rank ?? 'not returned', row.status_code ?? res.status]] }]);
  }
  if (provider === 'dataforseo') {
    if (!keywords.length) throw new Error('DataForSEO live needs at least one --keyword (each keyword is a paid request on your account)');
    const auth = Buffer.from(`${env.MENDSERP_DATAFORSEO_LOGIN}:${env.MENDSERP_DATAFORSEO_PASSWORD}`).toString('base64');
    const rows = [];
    for (const keyword of keywords.slice(0, 10)) {
      const res = await fetchImpl(plan.request.url, { method: 'POST',
        headers: { authorization: `Basic ${auth}`, 'content-type': 'application/json' },
        body: JSON.stringify([{ keyword, location_code: 2840, language_code: 'en' }]) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`DataForSEO HTTP ${res.status}: ${redact(JSON.stringify(json || {}).slice(0, 160))}`);
      const items = json?.tasks?.[0]?.result?.[0]?.items || [];
      const organic = items.filter(i => i.type === 'organic');
      const mine = organic.find(i => String(i.domain || '').toLowerCase().replace(/^www\./, '') === domainLc);
      rows.push([keyword, mine ? mine.rank_group ?? mine.rank_absolute ?? 'present' : 'not in returned results',
        mine?.url || '—', organic.length]);
    }
    return byokResult(provider, domain, {
      label: `LIVE SERP snapshot from DataForSEO with your account, fetched ${fetchedAt} (location_code 2840 = United States, en)`,
      keywords: rows.length, limits: plan.limits,
    }, [{ title: 'SERP snapshot', headers: ['Keyword', 'Your position', 'Your URL', 'Organic results returned'], rows }]);
  }
  // rank: generic interface
  const endpoint = env.MENDSERP_RANK_API_URL;
  if (!/^https:\/\//i.test(endpoint)) throw new Error('MENDSERP_RANK_API_URL must be an https URL');
  await assertPublicUrl(endpoint);
  const res = await fetchImpl(endpoint, { method: 'POST',
    headers: { authorization: `Bearer ${env.MENDSERP_RANK_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ domain, keywords }) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Rank provider HTTP ${res.status}: ${redact(JSON.stringify(json || {}).slice(0, 160))}`);
  const results = Array.isArray(json?.results) ? json.results : null;
  return byokResult(provider, domain, {
    label: `LIVE from your rank provider endpoint, fetched ${fetchedAt}`,
    'response shape': results ? '{results:[{keyword,position,url}]} as documented'
      : 'unexpected shape — raw keys: ' + Object.keys(json || {}).join(', ') + ' (adapt via a plugin; no positions were invented)',
    limits: plan.limits,
  }, [{ title: 'Rank results', headers: ['Keyword', 'Position', 'URL'],
    rows: (results || []).map(r => [r.keyword, r.position ?? 'not returned', r.url || '—']) }]);
}
