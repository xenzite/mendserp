// Optional headless rendering (--render). Core Mendserp stays raw-HTML and
// zero-dependency: this module only runs when the user asks for it, and it
// uses a Chrome/Chromium already installed on the system — nothing is
// downloaded and no package is added.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHtml } from './seo.mjs';
import { enrichIssueGuide } from './guide.mjs';

const PATH_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
const KNOWN_PATHS = [
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
  '/usr/bin/chromium-browser', '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

export const CHROME_INSTRUCTIONS = [
  'No Chrome/Chromium was found, so the rendered diff was skipped (the raw-HTML audit above is unaffected).',
  'To enable --render, install Google Chrome or Chromium, or point Mendserp at an existing one:',
  '  node scripts/audit.mjs <url|file|dir> --render --chrome /path/to/chrome',
  '  MENDSERP_CHROME=/path/to/chrome node scripts/audit.mjs <url|file|dir> --render',
  'Mendserp never downloads a browser and adds no dependency for this.',
].join('\n');

// Find a system Chrome/Chromium. Explicit path wins, then env, then PATH,
// then well-known install locations. Returns null when none exists.
export function findChrome({ explicit = null, env = process.env, exists = existsSync } = {}) {
  const candidates = [];
  // An explicitly configured browser that does not exist is a clear error,
  // not a reason to silently use a different one.
  if (explicit) return exists(explicit) ? explicit : null;
  if (env.MENDSERP_CHROME) return exists(env.MENDSERP_CHROME) ? env.MENDSERP_CHROME : null;
  if (env.CHROME_PATH) return exists(env.CHROME_PATH) ? env.CHROME_PATH : null;
  for (const dir of (env.PATH || '').split(delimiter).filter(Boolean))
    for (const name of PATH_NAMES) candidates.push(join(dir, name));
  candidates.push(...KNOWN_PATHS);
  for (const c of candidates) if (c && exists(c)) return c;
  return null;
}

// Render one page with headless Chrome and return the post-JavaScript DOM
// as HTML. No shell: the URL is a single argument. Local files become
// file:// URLs; only http/https/file targets are accepted.
export function renderWithChrome(target, { chromePath = null, timeoutMs = 30000, runner = execFile } = {}) {
  const chrome = findChrome({ explicit: chromePath });
  if (!chrome) return Promise.resolve({ available: false, instructions: CHROME_INSTRUCTIONS });
  let url;
  if (/^https?:\/\//.test(target)) url = target;
  else if (/^file:\/\//.test(target)) url = target;
  else if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return Promise.resolve({ available: false, error: `Refusing to render non-http(s) target: ${target}`, instructions: CHROME_INSTRUCTIONS });
  else url = pathToFileURL(resolve(target)).href;
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    // Chrome refuses to start as root (CI/containers) without this; only
    // then, or when the user explicitly opts in, is the sandbox disabled.
    ...((typeof process.getuid === 'function' && process.getuid() === 0) || process.env.MENDSERP_CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    '--disable-extensions', '--mute-audio',
    `--virtual-time-budget=${Math.min(Math.max(timeoutMs - 5000, 1000), 25000)}`,
    '--dump-dom', url,
  ];
  return new Promise(res => {
    runner(chrome, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      if (err && !stdout) return res({ available: false, chrome, error: `Chrome failed to render ${url}: ${String(err.message).split('\n')[0]}`, instructions: 'Check that the Chrome/Chromium binary runs headless on this machine (in containers it may need MENDSERP_CHROME_NO_SANDBOX=1), then re-run with --render. The raw-HTML audit above is unaffected.' });
      const html = String(stdout || '');
      if (!/<html[\s>]/i.test(html)) return res({ available: false, chrome, error: `Chrome returned no DOM for ${url}`, instructions: CHROME_INSTRUCTIONS });
      res({ available: true, chrome, url, html });
    });
  });
}

const FIELDS = [
  ['title', p => p.title], ['meta-description', p => p.description],
  ['canonical', p => p.canonical], ['h1', p => p.h1.join(' | ') || null],
  ['og:title', p => p.ogTitle], ['og:description', p => p.ogDescription],
  ['og:image', p => p.ogImage], ['twitter:card', p => p.twitterCard],
  ['lang', p => p.lang], ['viewport', p => p.viewport],
  ['schema-types', p => p.schemaTypes.join(', ') || null],
];

// Compare served HTML vs rendered DOM: what a raw-HTML crawler sees vs what
// a visitor (and a rendering crawler) sees. Pure and deterministic.
export function diffRendered(servedHtml, renderedHtml) {
  const served = parseHtml(servedHtml), rendered = parseHtml(renderedHtml);
  const fields = FIELDS.map(([id, get]) => {
    const s = get(served) || null, r = get(rendered) || null;
    const state = s === r ? (s ? 'same' : 'missing-both') : !s ? 'only-rendered' : !r ? 'only-served' : 'changed';
    return { id, served: s, rendered: r, state };
  });
  const words = { served: served.wordCount, rendered: rendered.wordCount };
  const links = { served: served.anchors.length, rendered: rendered.anchors.length };
  const images = { served: served.images, rendered: rendered.images };
  const onlyRendered = fields.filter(f => f.state === 'only-rendered').map(f => f.id);
  const contentJsOnly = words.served < 50 && words.rendered >= 50;
  const verdict = contentJsOnly || onlyRendered.length
    ? 'JavaScript-dependent: key content/metadata appears only after rendering. Crawlers and AI assistants that read served HTML will miss it — server-render or prerender it.'
    : words.rendered > words.served * 1.5 + 50
      ? 'Mostly server-rendered, but JavaScript adds a large share of the visible text. Check the added content is not your main copy.'
      : 'Served HTML already carries the content and metadata — rendering changes little. This is what you want.';
  const issue = (contentJsOnly || onlyRendered.length) ? enrichIssueGuide({
    id: 'js-rendering-diff', severity: 'high', page: 'rendered page',
    problem: `Key content/metadata appears only after JavaScript rendering (${onlyRendered.join(', ') || 'main content'}); served HTML has ${words.served} words vs rendered ${words.rendered}.`,
    evidence: `served words ${words.served}, rendered words ${words.rendered}; only-rendered fields: ${onlyRendered.join(', ') || 'none'}`,
    why: 'Crawlers and AI assistants that read served HTML may see an empty or incomplete page.',
    exactSolution: 'Server-render or prerender the main content and metadata so served HTML contains the real title, description, H1, canonical and body text.',
    solution: '<title>[Real page title]</title>\n<meta name="description" content="[Real 50-160 character summary]">\n<h1>[Real main heading]</h1>\n<p>[Real direct-answer paragraph in served HTML.]</p>',
    solutionLang: 'html',
    steps: ['Identify the framework rendering mode for this route.', 'Enable SSR/SSG/prerender for public content and metadata.', 'Deploy.'],
    verify: 'View source (Ctrl+U) shows real content without JavaScript; re-run audit --render and only-rendered fields are gone.',
  }) : null;
  return { available: true, words, links, images, fields, onlyRendered, contentJsOnly, verdict, issue };
}

export function renderDiffMarkdown(diff) {
  if (!diff) return '';
  if (!diff.available) return `## Rendered diff (--render)\n\n⚠️ ${diff.error || 'Chrome not available.'}\n\n\`\`\`text\n${diff.instructions || CHROME_INSTRUCTIONS}\n\`\`\`\n\n`;
  const rows = diff.fields.map(f => `| ${f.id} | ${f.state} | ${f.served ?? '—'} | ${f.rendered ?? '—'} |`).join('\n');
  const guide = diff.issue ? `\n\n### ${diff.issue.id}\n\n- **Problem:** ${diff.issue.problem}\n- **Why:** ${diff.issue.why}\n- **Exact Solution:** ${diff.issue.exactSolution}\n- **Code example:**\n\n\`\`\`html\n${diff.issue.codeExample.code}\n\`\`\`\n- **A-to-Z beginner steps:**\n${diff.issue.beginnerSteps.map((s,n)=>`  ${n+1}. ${s}`).join('\n')}\n- **Verify:** ${diff.issue.verify}\n` : '';
  return `## Rendered diff (--render, headless Chrome)\n\nServed HTML vs post-JavaScript DOM for \`${diff.url || 'target'}\`. The score above still grades the **served** HTML — that is what raw-HTML crawlers see.\n\n| | Served | Rendered |\n|---|---:|---:|\n| Words | ${diff.words.served} | ${diff.words.rendered} |\n| Links | ${diff.links.served} | ${diff.links.rendered} |\n| Images | ${diff.images.served} | ${diff.images.rendered} |\n\n| Field | State | Served | Rendered |\n|---|---|---|---|\n${rows}\n\n**Verdict:** ${diff.verdict}${guide}\n`;
}

export function renderDiffHtml(diff, escapeHtml) {
  if (!diff) return '';
  if (!diff.available) return `<h2>Rendered diff (--render)</h2><p>⚠️ ${escapeHtml(diff.error || 'Chrome not available.')}</p><pre>${escapeHtml(diff.instructions || CHROME_INSTRUCTIONS)}</pre>`;
  const rows = diff.fields.map(f => `<tr><td><code>${escapeHtml(f.id)}</code></td><td>${escapeHtml(f.state)}</td><td>${escapeHtml(f.served ?? '—')}</td><td>${escapeHtml(f.rendered ?? '—')}</td></tr>`).join('');
  const guide = diff.issue ? `<h3>${escapeHtml(diff.issue.id)}</h3><p><strong>Problem:</strong> ${escapeHtml(diff.issue.problem)}<br><strong>Why:</strong> ${escapeHtml(diff.issue.why)}<br><strong>Exact Solution:</strong> ${escapeHtml(diff.issue.exactSolution)}</p><strong>Code example:</strong><pre><code>${escapeHtml(diff.issue.codeExample.code)}</code></pre><strong>A-to-Z beginner steps:</strong><ol>${diff.issue.beginnerSteps.map(s=>`<li>${escapeHtml(s)}</li>`).join('')}</ol><p><strong>Verify:</strong> ${escapeHtml(diff.issue.verify)}</p>` : '';
  return `<h2>Rendered diff (--render, headless Chrome)</h2><p class="muted">Served HTML vs post-JavaScript DOM. The score still grades the served HTML.</p><table><thead><tr><th></th><th>Served</th><th>Rendered</th></tr></thead><tbody><tr><td>Words</td><td>${diff.words.served}</td><td>${diff.words.rendered}</td></tr><tr><td>Links</td><td>${diff.links.served}</td><td>${diff.links.rendered}</td></tr><tr><td>Images</td><td>${diff.images.served}</td><td>${diff.images.rendered}</td></tr></tbody></table><table><thead><tr><th>Field</th><th>State</th><th>Served</th><th>Rendered</th></tr></thead><tbody>${rows}</tbody></table><p><strong>Verdict:</strong> ${escapeHtml(diff.verdict)}</p>${guide}`;
}
