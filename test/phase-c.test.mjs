import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditHtml, parseHtml } from '../scripts/lib/seo.mjs';

const PHASE_C = ['meta-charset','theme-color','web-manifest','og-image-absolute','twitter-image',
  'canonical-absolute','empty-headings','noopener-links','descriptive-anchors','empty-links',
  'duplicate-ids','iframe-title','button-name','skip-link','image-lazy-loading','image-srcset',
  'modern-image-format','preconnect-hints','font-display','meta-refresh','inline-event-handlers',
  'hash-only-links'];

const BAD = `<!doctype html><html lang="en"><head><title>Bad Page Title Here</title>
<link rel="canonical" href="/page">
<meta property="og:image" content="/og.jpg">
<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">
<meta http-equiv="refresh" content="5;url=/elsewhere">
</head><body><h1>Hi</h1><h2></h2>
<a href="https://example.org" target="_blank">External</a>
<a href="/x">click here</a><a href="/y"></a><a href="#">top</a>
<div id="dup"></div><span id="dup"></span>
<iframe src="https://www.youtube.com/embed/x"></iframe>
<button type="button"></button>
<button type="button" onclick="go()">Go</button>
<img src="a.jpg" alt="a" width="10" height="10"><img src="b.png" alt="b" width="10" height="10">
<img src="c.jpg" alt="c" width="10" height="10"><img src="d.jpg" alt="d" width="10" height="10">
<img src="e.jpg" alt="e" width="10" height="10">
</body></html>`;

test('phase C: all 22 new checks exist and fail on a bad page with full guides', () => {
  const r = auditHtml(BAD, { url: 'https://example.com/page' });
  for (const id of PHASE_C) {
    const c = r.checks.find(x => x.id === id);
    assert.ok(c, `missing check ${id}`);
    assert.equal(c.status, 'fail', `${id} should fail, detail: ${c.detail}`);
    assert.ok(c.problem && c.why && c.solution && c.steps?.length >= 3 && c.verify,
      `${id} must carry Problem/Why/Solution/Steps/Verify`);
  }
});

test('phase C: checks pass on a clean page', () => {
  const good = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <title>Good Page Title Here</title><meta name="theme-color" content="#071631">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="canonical" href="https://example.com/page">
  <meta property="og:image" content="https://example.com/og.jpg">
  <meta name="twitter:image" content="https://example.com/og.jpg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter&display=swap" rel="stylesheet">
  </head><body><a href="#main">Skip to main content</a><main id="main"><h1>Hi</h1><h2>Section</h2>
  <a href="https://example.org" target="_blank" rel="noopener noreferrer">Example reference</a>
  <a href="/menu">See the full menu</a>
  <iframe src="https://www.youtube.com/embed/x" title="Product demo video"></iframe>
  <button type="button" aria-label="Open menu"></button>
  <img src="a.webp" srcset="a-400.webp 400w, a.webp 800w" alt="a" width="800" height="600">
  </main></body></html>`;
  const r = auditHtml(good, { url: 'https://example.com/page' });
  for (const id of PHASE_C) {
    const c = r.checks.find(x => x.id === id);
    assert.ok(!c || c.status === 'pass', `${id} should pass or be not-applicable, detail: ${c?.detail}`);
  }
});

test('phase C: parseHtml exposes raw evidence', () => {
  const p = parseHtml(BAD);
  assert.deepEqual(p.phaseC.dupIds, ['dup']);
  assert.equal(p.phaseC.metaRefresh, true);
  assert.ok(p.phaseC.inlineHandlers >= 1);
});
