// Mendserp project config — mendserp.config.json (v1.1, zero dependencies).
//
// One optional JSON file per project, discovered next to the audited folder
// (or in the current directory for URL targets), or pointed at with
// --config. It can:
//   ignore       glob patterns for pages to skip entirely (drafts, admin…)
//   suppress     known/accepted findings, each with a written reason —
//                suppressed checks are reported as "suppressed", never
//                silently dropped, and leave the score denominator
//   weights      override a check's scoring weight (0–20; 0 = report-only)
//   customChecks simple project rules evaluated on every audited page
//
// Example:
// {
//   "ignore": ["drafts/**", "**/*.draft.html"],
//   "suppress": [{ "check": "llms-txt", "reason": "decided against llms.txt" },
//                { "check": "word-count", "path": "legal/**", "reason": "short legal pages are fine" }],
//   "weights": { "title": 12, "twitter-card": 0 },
//   "customChecks": [
//     { "id": "privacy-link", "description": "Every page links the privacy policy",
//       "type": "require-text", "pattern": "/privacy", "weight": 3 },
//     { "id": "no-lorem", "description": "No placeholder copy ships",
//       "type": "forbid-text", "pattern": "lorem ipsum" },
//     { "id": "og-image-meta", "description": "og:image is set",
//       "type": "require-meta", "pattern": "og:image" },
//     { "id": "product-schema", "description": "Product pages carry Product schema",
//       "type": "require-schema-type", "pattern": "Product", "path": "products/**" },
//     { "id": "min-words-150", "description": "At least 150 words",
//       "type": "min-words", "value": 150 }
//   ]
// }
//
// Validation is strict on purpose: a typo in a config that silently does
// nothing is worse than an error. Unknown keys, bad globs/regexes, missing
// suppression reasons and out-of-range weights all fail with a clear list.
import { readFile, stat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';

export const CONFIG_FILENAME = 'mendserp.config.json';
export const CUSTOM_CHECK_TYPES = ['require-text', 'forbid-text', 'require-meta', 'require-schema-type', 'min-words', 'max-words'];
const TOP_KEYS = new Set(['$schema', 'ignore', 'suppress', 'weights', 'customChecks', 'plugins', 'report']);

// ---- glob matching -------------------------------------------------------
// Supported: ** (any depth), * (within one path segment), ? (one char).
// A pattern with no "/" matches the basename at any depth ("*.draft.html").
// A trailing "/**" also matches the folder itself ("drafts/**" ~ "drafts").
export function globToRegExp(glob) {
  const g = String(glob).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        // "**/" = zero or more whole segments; trailing "/**" handled below.
        if (g[i + 2] === '/') { re += '(?:[^/]+/)*'; i += 2; }
        else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}
export function matchGlob(pattern, path) {
  const p = String(path ?? '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
  const g = String(pattern).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
  if (!g) return false;
  if (globToRegExp(g).test(p)) return true;
  if (g.endsWith('/**') && p === g.slice(0, -3)) return true;
  if (!g.includes('/')) return globToRegExp(g).test(p.split('/').pop());
  return false;
}
export const isIgnored = (config, path) =>
  !!config && (config.ignore || []).some(g => matchGlob(g, path));

// ---- validation ----------------------------------------------------------
export function validateConfig(raw, source = CONFIG_FILENAME) {
  const errors = [];
  const fail = m => errors.push(`${source}: ${m}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { config: null, errors: [`${source}: top level must be a JSON object`] };
  }
  for (const k of Object.keys(raw))
    if (!TOP_KEYS.has(k)) fail(`unknown key "${k}" (allowed: ${[...TOP_KEYS].join(', ')})`);
  const config = { ignore: [], suppress: [], weights: {}, customChecks: [], plugins: [], report: {} };

  if (raw.ignore != null) {
    if (!Array.isArray(raw.ignore)) fail('"ignore" must be an array of glob strings');
    else for (const g of raw.ignore) {
      if (typeof g !== 'string' || !g.trim()) fail(`"ignore" entries must be non-empty strings, got ${JSON.stringify(g)}`);
      else config.ignore.push(g.trim());
    }
  }
  if (raw.suppress != null) {
    if (!Array.isArray(raw.suppress)) fail('"suppress" must be an array');
    else for (const s of raw.suppress) {
      const entry = typeof s === 'string' ? { check: s } : s;
      if (!entry || typeof entry !== 'object' || typeof entry.check !== 'string' || !entry.check.trim()) {
        fail(`"suppress" entries need a "check" id, got ${JSON.stringify(s)}`); continue;
      }
      if (typeof entry.reason !== 'string' || !entry.reason.trim()) {
        fail(`suppression of "${entry.check}" needs a "reason" — write down why this finding is accepted`); continue;
      }
      if (entry.path != null && typeof entry.path !== 'string') {
        fail(`suppression of "${entry.check}": "path" must be a glob string`); continue;
      }
      config.suppress.push({ check: entry.check.trim(), path: entry.path || null, reason: entry.reason.trim() });
    }
  }
  if (raw.weights != null) {
    if (typeof raw.weights !== 'object' || Array.isArray(raw.weights)) fail('"weights" must be an object of check-id -> number');
    else for (const [id, w] of Object.entries(raw.weights)) {
      if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 20)
        fail(`weight for "${id}" must be a number from 0 to 20, got ${JSON.stringify(w)}`);
      else config.weights[id] = w;
    }
  }
  if (raw.customChecks != null) {
    if (!Array.isArray(raw.customChecks)) fail('"customChecks" must be an array');
    else {
      const seen = new Set();
      for (const c of raw.customChecks) {
        if (!c || typeof c !== 'object') { fail(`customChecks entries must be objects, got ${JSON.stringify(c)}`); continue; }
        const label = c.id ? `custom check "${c.id}"` : 'custom check';
        if (typeof c.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(c.id)) { fail(`${label}: "id" must be lowercase letters/digits/hyphens`); continue; }
        if (seen.has(c.id)) { fail(`${label}: duplicate id`); continue; }
        seen.add(c.id);
        if (!CUSTOM_CHECK_TYPES.includes(c.type)) { fail(`${label}: "type" must be one of ${CUSTOM_CHECK_TYPES.join(', ')}`); continue; }
        if (typeof c.description !== 'string' || !c.description.trim()) { fail(`${label}: needs a "description" saying what it protects`); continue; }
        const needsPattern = !['min-words', 'max-words'].includes(c.type);
        if (needsPattern && typeof c.pattern !== 'string' && typeof c.regex !== 'string') {
          fail(`${label}: needs a "pattern" (literal text) or "regex"`); continue;
        }
        if (c.regex != null) {
          try { new RegExp(c.regex, 'i'); } catch (e) { fail(`${label}: invalid regex (${e.message})`); continue; }
        }
        if (!needsPattern && (typeof c.value !== 'number' || !Number.isFinite(c.value) || c.value < 0)) {
          fail(`${label}: needs a numeric "value"`); continue;
        }
        const weight = c.weight == null ? 3 : c.weight;
        if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > 20) {
          fail(`${label}: "weight" must be a number from 0 to 20`); continue;
        }
        if (c.path != null && typeof c.path !== 'string') { fail(`${label}: "path" must be a glob string`); continue; }
        if (c.severity != null && !['critical', 'high', 'medium', 'low'].includes(c.severity)) {
          fail(`${label}: "severity" must be critical|high|medium|low`); continue;
        }
        config.customChecks.push({
          id: c.id, description: c.description.trim(), type: c.type,
          pattern: c.pattern ?? null, regex: c.regex ?? null, value: c.value ?? null,
          weight, path: c.path || null, severity: c.severity || null,
          fix: typeof c.fix === 'string' && c.fix.trim() ? c.fix.trim() : null,
        });
      }
    }
  }

  // v1.3 (#29): community plugin checks — local .mjs/.js files only,
  // resolved relative to the config file. Remote/package plugins are
  // refused here and again in the loader (docs/PLUGINS.md).
  if (raw.plugins != null) {
    if (!Array.isArray(raw.plugins)) fail('"plugins" must be an array of local file paths');
    else for (const pl of raw.plugins) {
      if (typeof pl !== 'string' || !pl.trim()) { fail(`"plugins" entries must be non-empty strings, got ${JSON.stringify(pl)}`); continue; }
      const path = pl.trim();
      if (/^[a-z][a-z0-9+.-]*:/i.test(path) || (!path.startsWith('.') && !path.startsWith('/')))
        { fail(`plugin "${path}": only local file paths are allowed (./my-checks.mjs)`); continue; }
      if (!/\.(mjs|js)$/i.test(path)) { fail(`plugin "${path}": must be a .mjs or .js file`); continue; }
      config.plugins.push(path);
    }
  }
  // v1.3 (#30): client-report branding for --client-report.
  if (raw.report != null) {
    if (typeof raw.report !== 'object' || Array.isArray(raw.report)) fail('"report" must be an object');
    else {
      const REPORT_KEYS = new Set(['client', 'logo', 'preparedBy', 'footer']);
      for (const [k, v] of Object.entries(raw.report)) {
        if (!REPORT_KEYS.has(k)) { fail(`"report.${k}" is not a known key (allowed: ${[...REPORT_KEYS].join(', ')})`); continue; }
        if (typeof v !== 'string' || !v.trim()) { fail(`"report.${k}" must be a non-empty string`); continue; }
        if (k === 'logo' && !/^(https:\/\/|\/|\.\/|data:image\/)/.test(v.trim()))
          { fail('"report.logo" must be an https URL, a local path, or a data:image URI'); continue; }
        config.report[k] = v.trim();
      }
    }
  }
  return { config: errors.length ? null : config, errors };
}

// ---- loading / discovery -------------------------------------------------
// Explicit --config wins. Otherwise look in the target folder first (the
// site being audited owns its config), then the current directory (where
// the command runs — the usual place for URL audits). Returns
// { config, path } with config=null when no file exists; throws with a
// readable message when a file exists but is invalid.
export async function loadConfig({ explicit = null, targetDir = null, cwd = process.cwd() } = {}) {
  const candidates = [];
  if (explicit) candidates.push(resolve(explicit));
  else {
    if (targetDir) candidates.push(join(resolve(targetDir), CONFIG_FILENAME));
    candidates.push(join(resolve(cwd), CONFIG_FILENAME));
  }
  for (const path of [...new Set(candidates)]) {
    let text;
    try { text = await readFile(path, 'utf8'); }
    catch (e) {
      if (explicit) throw new Error(`--config: cannot read ${path} (${e.message})`);
      continue;
    }
    let raw;
    try { raw = JSON.parse(text); }
    catch (e) { throw new Error(`${path}: invalid JSON (${e.message})`); }
    const { config, errors } = validateConfig(raw, path);
    if (errors.length) throw new Error(errors.join('\n'));
    if (config) config.configDir = dirname(path);
    return { config, path };
  }
  return { config: null, path: null };
}

// For a local target, the folder whose config applies: the folder itself,
// or the file's folder. URL targets get null (cwd config still applies).
export async function configDirForTarget(target) {
  if (/^https?:\/\//.test(target)) return null;
  try {
    const st = await stat(target);
    return st.isDirectory() ? target : dirname(resolve(target));
  } catch { return null; }
}

// ---- applying config to checks -------------------------------------------
// Evaluate one custom check against a page. `parsed` is seo.mjs parseHtml
// output (title, schemaTypes, wordCount, …); `html` is the served markup.
export function evaluateCustomCheck(rule, { html = '', parsed = null } = {}) {
  const find = () => {
    if (rule.regex) return new RegExp(rule.regex, 'i').test(html);
    return html.toLowerCase().includes(String(rule.pattern).toLowerCase());
  };
  switch (rule.type) {
    case 'require-text': {
      const ok = find();
      return { pass: ok, detail: ok ? `found "${rule.pattern || rule.regex}"` : `missing "${rule.pattern || rule.regex}"` };
    }
    case 'forbid-text': {
      const found = find();
      return { pass: !found, detail: found ? `forbidden text present: "${rule.pattern || rule.regex}"` : `no "${rule.pattern || rule.regex}"` };
    }
    case 'require-meta': {
      const name = String(rule.pattern || '').toLowerCase();
      const ok = [...html.matchAll(/<meta\b[^>]*>/gi)].some(m =>
        new RegExp(`(?:name|property)\\s*=\\s*["']${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'i').test(m[0]));
      return { pass: ok, detail: ok ? `meta ${rule.pattern} present` : `meta ${rule.pattern} missing` };
    }
    case 'require-schema-type': {
      const types = parsed?.schemaTypes || [];
      const ok = types.some(t => t.toLowerCase() === String(rule.pattern).toLowerCase());
      return { pass: ok, detail: ok ? `schema type ${rule.pattern} present` : `schema type ${rule.pattern} missing (found: ${types.join(', ') || 'none'})` };
    }
    case 'min-words': {
      const n = parsed?.wordCount ?? 0;
      return { pass: n >= rule.value, detail: `${n} words (custom minimum ${rule.value})` };
    }
    case 'max-words': {
      const n = parsed?.wordCount ?? 0;
      return { pass: n <= rule.value, detail: `${n} words (custom maximum ${rule.value})` };
    }
    default: return { pass: false, detail: `unknown custom check type ${rule.type}` };
  }
}

// Apply weights + custom checks + suppressions to one page's check list.
// Returns a new array; suppressed checks keep their original status in
// `originalStatus` and carry the written reason, so reports can show them.
export function applyConfigToChecks(checks, config, { pagePath = null, html = null, parsed = null, custom = true } = {}) {
  if (!config) return checks;
  let out = checks.map(c => ({ ...c }));
  for (const c of out) {
    if (config.weights[c.id] != null) {
      c.defaultWeight = c.weight;
      c.weight = config.weights[c.id];
    }
  }
  if (custom && html != null) {
    for (const rule of config.customChecks) {
      if (rule.path && !matchGlob(rule.path, pagePath || '')) continue;
      if (out.some(c => c.id === rule.id))
        throw new Error(`mendserp.config.json: custom check id "${rule.id}" collides with a built-in check — rename it`);
      const { pass, detail } = evaluateCustomCheck(rule, { html, parsed });
      out.push({
        id: rule.id, weight: config.weights[rule.id] ?? rule.weight,
        severity: rule.severity || (rule.weight >= 6 ? 'high' : rule.weight >= 3 ? 'medium' : 'low'),
        status: pass ? 'pass' : 'fail', detail,
        fix: rule.fix || rule.description, why: rule.description, custom: true,
        evidence: `${pagePath || 'page'} — observed: ${detail} (custom check from mendserp.config.json)`,
      });
    }
  }
  for (const c of out) {
    const s = config.suppress.find(x => x.check === c.id && (!x.path || matchGlob(x.path, pagePath || '')));
    if (s) {
      c.originalStatus = c.status;
      c.status = 'suppressed';
      c.suppressedReason = s.reason;
    }
  }
  return out;
}

// Score helpers that respect suppressions: a suppressed check leaves both
// the numerator and the denominator (it is neither passed nor failed).
export const scoredChecks = checks => checks.filter(c => c.status !== 'suppressed');
export function scoreOf(checks) {
  const scored = scoredChecks(checks);
  const total = scored.reduce((a, c) => a + c.weight, 0);
  if (!total) return 100;
  const got = scored.filter(c => c.status === 'pass').reduce((a, c) => a + c.weight, 0);
  return Math.round(got / total * 100);
}
