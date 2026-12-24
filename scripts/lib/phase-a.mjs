// Mendserp Phase A (v2.1): full Security category, competitor comparison,
// SEO Priority Score + Quick Wins, template grouping, PDF/CSV export,
// stable JSON schema v2, and a basic server/API mode.
// Honesty: public evidence only. No invented traffic, backlinks, volume,
// rank or revenue. Exposed-file probes run ONLY with explicit consent.
import { createServer } from 'node:http';
import { resolveTxt, resolveMx, resolveNs, resolveCaa, resolve4, resolve6 } from 'node:dns/promises';
import { safeFetch, assertPublicUrl, MENDSERP_VERSION } from './seo.mjs';
import { analyzeSecurityHeaders } from './depth.mjs';
import { enrichIssueGuide, enrichIssueGuides } from './guide.mjs';

export const PHASE_A_VERSION = '2.1.0';
export const SCHEMA_VERSION = 2;

const issue = (id, severity, page, problem, evidence, why, solution, steps, verify) =>
  enrichIssueGuide({ id, severity, page, url: page, problem, evidence, why, exactSolution: solution, solution, steps, verify });

// ---------------------------------------------------------------- priority
const SEV = { critical: 100, high: 70, error: 70, medium: 40, warning: 40, low: 15, notice: 10, info: 5 };
const QUICK_IDS = /viewport|og-|twitter|lang|alt|title|meta-description|h1|favicon|security-x-|security-referrer|security-permissions|image-dimensions|canonical|robots|sitemap|llms/i;
export function priorityFor(issueObj = {}, affectedCount = 1) {
  const sev = SEV[String(issueObj.severity || 'medium').toLowerCase()] ?? 40;
  const reach = Math.min(30, Math.log2(1 + Math.max(1, affectedCount)) * 8);
  const quick = QUICK_IDS.test(issueObj.id || issueObj.check || '');
  const effort = quick ? 'quick' : (sev >= 70 ? 'medium' : 'medium');
  const fixMinutes = quick ? 5 : sev >= 70 ? 30 : 15;
  const impact = sev >= 70 ? 'high' : sev >= 40 ? 'medium' : 'low';
  const score = Math.round(Math.min(100, sev * 0.7 + reach + (quick ? 10 : 0)));
  return { priorityScore: score, impact, effort, fixMinutes,
    priority: score >= 75 ? 'critical' : score >= 55 ? 'high' : score >= 35 ? 'medium' : 'low',
    reason: `${issueObj.severity || 'medium'} severity, affects ${affectedCount} page(s)${quick ? ', quick template fix' : ''}. Checklist priority only — not a ranking/traffic prediction.` };
}

export function templateKey(url = '') {
  try {
    const p = new URL(url, 'https://x.local').pathname;
    return p.replace(/\/\d+(?=\/|$)/g, '/:id')
      .replace(/\/[0-9a-f]{8,}-[0-9a-f-]{8,}(?=\/|$)/gi, '/:id')
      .replace(/\/(product|products|item|post|blog|article|page)\/[^/]+/gi, '/$1/:slug')
      .replace(/\/[^/]{25,}(?=\/|$)/g, '/:slug') || '/';
  } catch { return String(url); }
}

/** Group duplicate issues by id+template; keeps one guide, lists pages. */
export function groupIssues(issues = []) {
  const map = new Map();
  for (const i of issues) {
    const page = i.page || i.url || '';
    const key = `${i.id || i.check || i.problem}|${templateKey(page)}`;
    if (!map.has(key)) map.set(key, { ...i, affectedPages: [], affectedCount: 0, template: templateKey(page) });
    const g = map.get(key);
    if (page && !g.affectedPages.includes(page)) g.affectedPages.push(page);
    g.affectedCount = g.affectedPages.length || 1;
  }
  const groups = [...map.values()].map(g => ({ ...g, ...priorityFor(g, g.affectedCount) }))
    .sort((a, b) => b.priorityScore - a.priorityScore);
  return groups;
}

export function quickWins(issues = [], limit = 5) {
  const groups = groupIssues(issues);
  const fixFirst = groups.slice(0, 5);
  const tenMinute = groups.filter(g => g.fixMinutes <= 10).slice(0, limit);
  return { fixFirst, tenMinute, groups,
    note: 'Priority = severity × reach × effort from observed evidence. Not a ranking or traffic prediction.' };
}

// ---------------------------------------------------------------- security
export function securityGrade(score) {
  if (score == null) return null;
  return score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 65 ? 'C' : score >= 50 ? 'D' : 'F';
}

export function analyzeMixedContent(html = '', pageUrl = '') {
  const issues = [];
  if (!/^https:/i.test(pageUrl)) return { mixed: [], issues };
  const mixed = [...String(html).matchAll(/(?:src|href|action)\s*=\s*["'](http:\/\/[^"']+)["']/gi)].map(m => m[1]);
  const uniq = [...new Set(mixed)];
  if (uniq.length) issues.push(issue('security-mixed-content', 'high', pageUrl,
    `Mixed content: ${uniq.length} http:// resource(s) on an HTTPS page`,
    uniq.slice(0, 5).join(', '),
    'Browsers block or warn on insecure resources; they can be altered in transit and break the padlock.',
    'Load every resource over https:// (or protocol-relative only where the host supports TLS).',
    ['Find each http:// src/href in templates and content.', 'Change to https:// after confirming the host serves TLS.', 'Deploy and check the browser console.'],
    'Re-run Mendserp; no mixed-content issue. Browser console shows no mixed-content warnings.'));
  return { mixed: uniq, issues };
}

export function analyzeCookies(headers = {}, pageUrl = '') {
  // analyzeSecurityHeaders already checks a single set-cookie; this handles arrays.
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const issues = [], rows = [];
  for (const c of list) {
    const name = String(c).split('=')[0];
    const missing = ['secure', 'httponly', 'samesite'].filter(f => !new RegExp(`;\\s*${f}`, 'i').test(c));
    rows.push([name, missing.length ? `missing ${missing.join(', ')}` : 'Secure+HttpOnly+SameSite']);
    if (missing.length) issues.push(issue('security-cookie-flags', 'medium', pageUrl,
      `Cookie "${name}" missing ${missing.join(', ')}`, String(c).slice(0, 160),
      'Secure stops leakage over http, HttpOnly blocks XSS cookie theft, SameSite blunts CSRF.',
      `Set-Cookie: ${name}=value; Secure; HttpOnly; SameSite=Lax; Path=/`,
      ['Add missing flags where the cookie is set.', 'Redeploy and re-login to test.'],
      'curl -I shows Secure, HttpOnly and SameSite on the cookie.'));
  }
  return { cookies: rows, issues };
}

async function dnsSafe(fn, name) { try { return await fn(name); } catch (e) { return { error: e.code || e.message }; } }

export async function analyzeDnsEmail(domain, { resolveImpl = null } = {}) {
  const R = resolveImpl || { txt: resolveTxt, mx: resolveMx, ns: resolveNs, caa: resolveCaa, a: resolve4, aaaa: resolve6 };
  const [txt, dmarcTxt, mx, ns, caa, a, aaaa] = await Promise.all([
    dnsSafe(R.txt, domain), dnsSafe(R.txt, `_dmarc.${domain}`), dnsSafe(R.mx, domain),
    dnsSafe(R.ns, domain), dnsSafe(R.caa, domain), dnsSafe(R.a, domain), dnsSafe(R.aaaa, domain)]);
  const flat = r => Array.isArray(r) ? r.flat().join(' ') : '';
  const spf = flat(txt).match(/v=spf1[^"]*/i)?.[0] || null;
  const dmarc = flat(dmarcTxt).match(/v=DMARC1[^"]*/i)?.[0] || null;
  // DKIM selectors are not discoverable from DNS alone; probe common ones passively.
  let dkim = null;
  for (const sel of ['default', 'google', 'selector1', 'selector2', 'k1', 'mail']) {
    const r = await dnsSafe(R.txt, `${sel}._domainkey.${domain}`);
    if (Array.isArray(r) && /v=DKIM1|p=/i.test(flat(r))) { dkim = sel; break; }
  }
  const issues = [], page = `https://${domain}`;
  const hasMx = Array.isArray(mx) && mx.length > 0;
  if (hasMx && !spf) issues.push(issue('security-spf-missing', 'medium', page,
    'No SPF record for a domain that receives mail', `MX present, no v=spf1 TXT on ${domain}`,
    'Without SPF, anyone can spoof mail from your domain more easily; receivers may junk your real mail.',
    `TXT @ "v=spf1 include:[your-mail-provider] -all"`,
    ['Ask your mail provider for its SPF include value.', 'Add the TXT record at DNS.', 'Wait for propagation and test.'],
    'dig TXT ' + domain + ' shows v=spf1.'));
  if (hasMx && !dmarc) issues.push(issue('security-dmarc-missing', 'medium', page,
    'No DMARC record', `No v=DMARC1 TXT on _dmarc.${domain}`,
    'DMARC tells receivers what to do with spoofed mail and gives you reports.',
    `TXT _dmarc "v=DMARC1; p=none; rua=mailto:dmarc@${domain}"  (start p=none, tighten to quarantine/reject)`,
    ['Add the _dmarc TXT record with p=none.', 'Read reports for 2 weeks.', 'Tighten policy.'],
    'dig TXT _dmarc.' + domain + ' shows v=DMARC1.'));
  if (hasMx && !dkim) issues.push(issue('security-dkim-not-found', 'low', page,
    'No DKIM found on common selectors (default/google/selector1/selector2/k1/mail)',
    'DKIM selector cannot be discovered from DNS alone; a custom selector may exist.',
    'DKIM signs outgoing mail so receivers can verify it was not altered.',
    'Enable DKIM signing in your mail provider and publish its selector TXT record.',
    ['Turn on DKIM in the provider admin.', 'Publish the selector record.', 'Send a test mail and check Authentication-Results.'],
    'Test mail shows dkim=pass. If you use a custom selector, this check is inconclusive.'));
  const dnsHealth = {
    ns: Array.isArray(ns) ? ns : [], mx: hasMx ? mx.map(m => m.exchange || m) : [],
    a: Array.isArray(a) ? a : [], aaaa: Array.isArray(aaaa) ? aaaa : [],
    caa: Array.isArray(caa) ? caa : [], spf, dmarc, dkimSelector: dkim,
  };
  if (!dnsHealth.ns.length) issues.push(issue('dns-no-ns', 'high', page,
    'No NS records resolved', `NS lookup for ${domain} returned nothing`,
    'Without nameservers the domain cannot resolve reliably.',
    'Set nameservers at your registrar to your DNS host.',
    ['Check registrar NS settings.', 'Point to the DNS host.', 'Wait for propagation.'],
    'dig NS ' + domain + ' returns nameservers.'));
  return { domain, dnsHealth, issues: enrichIssueGuides(issues) };
}

export const EXPOSED_PATHS = ['/.env', '/.git/config', '/wp-config.php.bak', '/backup.sql', '/.DS_Store', '/phpinfo.php'];
export async function checkExposedFiles(origin, { consent = false, fetchImpl = globalThis.fetch, allowPrivate = false, lookupImpl = null } = {}) {
  if (!consent) return { checked: false, consentRequired: true, exposed: [], issues: [],
    note: 'Exposed-file probes are OFF by default. Run only on a site you own/are authorized to test, with --security-consent.' };
  const exposed = [], issues = [];
  for (const path of EXPOSED_PATHS) {
    const r = await safeFetch(origin + path, { fetchImpl, allowPrivate, lookupImpl, maxBytes: 4096, timeoutMs: 8000 });
    const looksReal = r.ok && r.body && !/<html/i.test(r.body.slice(0, 200));
    if (looksReal) {
      exposed.push(path);
      issues.push(issue('security-exposed-file', 'critical', origin + path,
        `Sensitive file publicly reachable: ${path}`, `${origin + path} returned HTTP ${r.status} with non-HTML content (content not stored in report)`,
        'Exposed config/backup files can leak credentials and database data.',
        'Remove the file from the web root, block it at the server, and rotate any secrets it contained.',
        ['Remove/block the file now.', 'Rotate every secret that was in it.', 'Check access logs for downloads.', 'Redeploy.'],
        `curl -I ${origin + path} returns 403/404.`));
    }
  }
  return { checked: true, exposed, issues: enrichIssueGuides(issues) };
}

/** Full security category. Passive by default; exposed files need consent. */
export async function analyzeSecurityFull({ url, headers = {}, html = '', tls = null,
  consent = false, fetchImpl = globalThis.fetch, allowPrivate = false, lookupImpl = null,
  dnsResolveImpl = null, skipDns = false } = {}) {
  const base = analyzeSecurityHeaders({ url, headers });
  const mixed = analyzeMixedContent(html, url);
  const cookies = analyzeCookies(headers, url);
  const issues = [...base.issues, ...mixed.issues, ...cookies.issues];
  // De-dupe cookie issue if base already reported it for same cookie set.
  const seen = new Set(); const deduped = issues.filter(i => {
    const k = i.id + '|' + i.problem; if (seen.has(k)) return false; seen.add(k); return true; });
  let dns = null, exposed = { checked: false, exposed: [], issues: [] };
  let domain = null, origin = null;
  try { const u = new URL(url); domain = u.hostname; origin = u.origin; } catch {}
  if (domain && !skipDns && !allowPrivate) {
    try { dns = await analyzeDnsEmail(domain, { resolveImpl: dnsResolveImpl }); deduped.push(...dns.issues); }
    catch { dns = null; }
  }
  if (origin) { exposed = await checkExposedFiles(origin, { consent, fetchImpl, allowPrivate, lookupImpl }); deduped.push(...exposed.issues); }
  if (tls?.checked && tls.daysLeft != null && tls.daysLeft < 30)
    deduped.push(issue('tls-expiring', tls.daysLeft < 7 ? 'critical' : 'high', url,
      `TLS certificate expires in ${tls.daysLeft} day(s) (${tls.validTo})`,
      `issuer ${tls.issuer || 'unknown'}, valid to ${tls.validTo}`,
      'An expired certificate takes the site offline for visitors.',
      'Renew the certificate and enable auto-renewal.',
      ['Renew now.', 'Enable auto-renew.', 'Verify new expiry.'],
      'Re-run Mendserp; TLS days-left above 30.'));
  if (tls?.checked && tls.authorized === false)
    deduped.push(issue('tls-untrusted', 'critical', url,
      'TLS certificate is not trusted (self-signed/expired/mismatched)', `authorized=false, issuer ${tls.issuer || 'unknown'}`,
      'Browsers show a full-page warning; most visitors leave.',
      'Install a publicly trusted certificate for this exact hostname.',
      ['Issue a Let’s Encrypt/host certificate.', 'Install for the hostname.', 'Test in a private window.'],
      'Browser shows a valid padlock with no warning.'));
  const sevPenalty = { critical: 25, high: 12, medium: 6, low: 2 };
  const score = Math.max(0, 100 - deduped.reduce((n, i) => n + (sevPenalty[i.severity] || 4), 0));
  return { kind: 'security-full', title: 'Security (full category)',
    health: score, score, grade: securityGrade(score),
    summary: { url, grade: securityGrade(score), score, issues: deduped.length,
      tlsDaysLeft: tls?.daysLeft ?? null, mixedContent: mixed.mixed.length,
      exposedChecked: exposed.checked, exposed: exposed.exposed,
      scope: 'Passive/public checks only — not a penetration test. Exposed-file probes need --security-consent and ownership/authorization.' },
    tables: [...(base.tables || []),
      ...(cookies.cookies.length ? [{ title: 'Cookies', headers: ['Cookie', 'Flags'], rows: cookies.cookies }] : []),
      ...(dns ? [{ title: 'DNS / email authentication', headers: ['Record', 'Value'], rows: [
        ['NS', dns.dnsHealth.ns.join(', ') || '—'], ['MX', dns.dnsHealth.mx.join(', ') || '—'],
        ['SPF', dns.dnsHealth.spf || 'missing'], ['DMARC', dns.dnsHealth.dmarc || 'missing'],
        ['DKIM selector', dns.dnsHealth.dkimSelector || 'not found on common selectors'],
        ['CAA', dns.dnsHealth.caa.length ? JSON.stringify(dns.dnsHealth.caa) : '—']] }] : [])],
    dns, exposed, issues: enrichIssueGuides(deduped) };
}

// ---------------------------------------------------------------- competitor
const CATS = ['overall', 'technical', 'content', 'authority', 'aiSearch', 'performance', 'accessibility', 'security'];
export function compareAudits(you, rival) {
  const ys = you.scores || {}, rs = rival.scores || {};
  const rows = CATS.map(c => ({ category: c, you: ys[c] ?? null, competitor: rs[c] ?? null,
    delta: (ys[c] != null && rs[c] != null) ? ys[c] - rs[c] : null }));
  const behind = rows.filter(r => r.delta != null && r.delta < 0).sort((a, b) => a.delta - b.delta);
  const ahead = rows.filter(r => r.delta != null && r.delta > 0);
  const yourIds = new Set((you.issues || []).map(i => i.id));
  const rivalIds = new Set((rival.issues || []).map(i => i.id));
  const onlyYou = groupIssues((you.issues || []).filter(i => !rivalIds.has(i.id)));
  const fixList = [...onlyYou, ...groupIssues(you.issues || []).filter(g => !onlyYou.some(o => o.id === g.id))]
    .sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 10);
  return { you: you.meta?.finalUrl || you.target, competitor: rival.meta?.finalUrl || rival.target,
    rows, behind, ahead,
    whyCompetitorAhead: behind.map(r => `${r.category}: competitor ${r.competitor}% vs you ${r.you}% (${r.delta})`),
    fixList,
    note: 'Public crawl evidence only. No traffic, backlink, volume or rank data is invented; import/BYOK for those. Beating a checklist score does not guarantee outranking.' };
}
export function renderCompareMarkdown(cmp) {
  const lines = [`# Mendserp competitor comparison`, '', `You: ${cmp.you}`, `Competitor: ${cmp.competitor}`, '',
    '| Category | You | Competitor | Delta |', '|---|---:|---:|---:|',
    ...cmp.rows.map(r => `| ${r.category} | ${r.you ?? '—'} | ${r.competitor ?? '—'} | ${r.delta ?? '—'} |`), '',
    '## Why the competitor is ahead (public evidence)',
    ...(cmp.whyCompetitorAhead.length ? cmp.whyCompetitorAhead.map(x => `- ${x}`) : ['- You are not behind in any measured category.']), '',
    '## Prioritized fix list to close the gap'];
  for (const g of cmp.fixList) lines.push('', `### [${g.priority} · impact ${g.impact} · ~${g.fixMinutes} min · ${g.affectedCount} page(s)] ${g.problem}`,
    `- **Why:** ${g.why}`, `- **Exact Solution:** ${g.exactSolution}`,
    '- **Code example:**', '```' + (g.codeExample?.language || 'text'), g.codeExample?.code || '', '```',
    '- **A-to-Z beginner steps:**', ...(g.beginnerSteps || []).map((s, n) => `  ${n + 1}. ${s}`),
    `- **Verify:** ${g.verify}`);
  lines.push('', `_${cmp.note}_`);
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------- exports
const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function renderIssuesCsv(result, target = '') {
  const groups = result.priority?.groups || groupIssues(result.issues || []);
  const rows = [['target', 'priority', 'priority_score', 'impact', 'effort', 'fix_minutes', 'severity', 'check', 'template', 'affected_count', 'affected_pages', 'problem', 'why', 'exact_solution', 'beginner_steps', 'code_example', 'verify']];
  for (const g of groups) rows.push([target, g.priority, g.priorityScore, g.impact, g.effort, g.fixMinutes, g.severity, g.id, g.template, g.affectedCount,
    (g.affectedPages || []).join(' '), g.problem, g.why, g.exactSolution,
    (g.beginnerSteps || []).map((s, n) => `${n + 1}. ${s}`).join('\n'), g.codeExample?.code || '', g.verify]);
  return rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
}

/** Minimal zero-dependency PDF (text report, Helvetica, multi-page). */
export function renderPdfReport(result, target = '') {
  const s = result.scores || {};
  const lines = [`Mendserp audit - ${target || result.meta?.finalUrl || ''}`,
    `Overall ${s.overall ?? result.score ?? '-'}%  Technical ${s.technical ?? '-'}  Content ${s.content ?? '-'}  Security ${s.security ?? '-'} (${result.security?.grade || '-'})`, ''];
  const qw = result.priority || quickWins(result.issues || []);
  lines.push('Fix first:');
  for (const g of qw.fixFirst) lines.push(`- [${g.priority}] ${g.problem} (~${g.fixMinutes} min, ${g.affectedCount} page(s))`);
  lines.push('', 'Issues (Problem -> Why -> Solution -> Verify):');
  for (const g of (qw.groups || []).slice(0, 60)) {
    lines.push('', `[${g.severity}] ${g.problem}`, `Why: ${g.why}`, `Solution: ${g.exactSolution}`, `Verify: ${g.verify}`);
  }
  lines.push('', 'A score is a checklist result, not a ranking guarantee.');
  const wrap = [];
  for (const l of lines) {
    const clean = String(l).replace(/[^\x20-\x7E]/g, '?');
    if (!clean) { wrap.push(''); continue; }
    for (let i = 0; i < clean.length; i += 95) wrap.push(clean.slice(i, i + 95));
  }
  const pages = [];
  for (let i = 0; i < wrap.length; i += 48) pages.push(wrap.slice(i, i + 48));
  if (!pages.length) pages.push(['Mendserp audit']);
  const esc = t => t.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const objects = [];
  const add = body => { objects.push(body); return objects.length; };
  const fontId = 3;
  const pageIds = pages.map((_, i) => 4 + i * 2);
  const contentIds = pages.map((_, i) => 5 + i * 2);
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((pageLines, i) => {
    const stream = ['BT /F1 10 Tf 40 800 Td 14 TL', ...pageLines.map(l => `(${esc(l)}) Tj T*`), 'ET'].join('\n');
    objects[pageIds[i] - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`;
    objects[contentIds[i] - 1] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

// ---------------------------------------------------------------- schema v2
export function schemaV2(result, target = '') {
  const qw = result.priority || quickWins(result.issues || []);
  return { schemaVersion: SCHEMA_VERSION, tool: 'mendserp', engineVersion: MENDSERP_VERSION,
    target: target || result.meta?.finalUrl || null,
    status: 'completed', auditedAt: result.meta?.crawledAt || new Date().toISOString(),
    scores: result.scores || { overall: result.score ?? null },
    security: result.security ? { score: result.security.score, grade: result.security.grade } : null,
    priority: { fixFirst: qw.fixFirst, tenMinute: qw.tenMinute, note: qw.note },
    groupedIssues: qw.groups, issues: result.issues || [],
    excludedChecks: result.excludedChecks || [],
    limitations: ['Checklist score, not a ranking guarantee.', 'No invented traffic/backlinks/volume/rank.'] };
}

// ---------------------------------------------------------------- server
export function createApiServer({ auditFn, rateLimitPerMinute = 10 } = {}) {
  const hits = new Map();
  const server = createServer(async (req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
    if (recent.length >= rateLimitPerMinute) return send(429, { error: 'rate limit exceeded' });
    recent.push(now); hits.set(ip, recent);
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/health')
        return send(200, { ok: true, tool: 'mendserp', version: MENDSERP_VERSION, schemaVersion: SCHEMA_VERSION });
      if (req.method === 'POST' && url.pathname === '/v2/audits') {
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 65536) return send(413, { error: 'body too large' }); }
        const { url: target, securityConsent = false, maxPages = 20 } = JSON.parse(body || '{}');
        if (!target) return send(400, { error: 'url required' });
        await assertPublicUrl(target); // SSRF guard
        const fn = auditFn || (await import('./auto.mjs')).autoAudit;
        const result = await fn(target, { maxPages: Math.min(50, Math.max(1, maxPages)), securityConsent: !!securityConsent });
        return send(200, schemaV2(result, target));
      }
      if (req.method === 'POST' && url.pathname === '/v2/compare') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { url: a, competitor: b } = JSON.parse(body || '{}');
        if (!a || !b) return send(400, { error: 'url and competitor required' });
        await assertPublicUrl(a); await assertPublicUrl(b);
        const fn = auditFn || (await import('./auto.mjs')).autoAudit;
        const [you, rival] = [await fn(a, { maxPages: 20 }), await fn(b, { maxPages: 20 })];
        return send(200, compareAudits(you, rival));
      }
      return send(404, { error: 'not found', routes: ['GET /health', 'POST /v2/audits', 'POST /v2/compare'] });
    } catch (e) { return send(e.name === 'SsrfBlockedError' ? 400 : 500, { error: e.message }); }
  });
  return server;
}
