---
name: seo-performance
description: "Speed work that search engines reward: LCP, CLS, INP basics, page weight, render-blocking resources, caching and compression. Use when pages feel slow."
---
# Performance and Core Web Vitals

## When to use
Pages load slowly on mobile, PageSpeed scores are red, or the user asks about Core Web Vitals.

**Ask for first:** Live URL (lab tools need the real page) plus the build folder if fixes will be coded. Note the audience's typical device/network if known.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <url|file|dir> --base <site-url>
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit first: `page-weight` (HTML over ~100 KB) and `render-blocking` head scripts are the two speed signals Mendserp can see without a browser. Say clearly that real LCP/CLS/INP need field/lab data (PageSpeed Insights, Search Console CWV report).
4. Find the LCP element (usually the hero image or headline): preload it, serve it sized and compressed, never lazy-load it. Everything below the fold lazy-loads.
5. Kill layout shift: width/height on images and embeds, reserve space for banners/ads, load fonts with `font-display: swap` and subset them.
6. Cut render-blocking: `defer`/`async` or module scripts, inline only critical CSS, remove unused plugins/widgets — measure before and after each change, one at a time.
7. Turn on compression (gzip/brotli) and cache headers for static assets at the host/CDN. Re-audit, then re-run PageSpeed on the same URL and compare.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `page-weight`, `render-blocking`, `image-dimensions`, `image-alt`, `viewport`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** LCP/CLS/INP field data, server response time (TTFB), total transfer size, third-party script cost, cache/compression headers, font loading.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The homepage HTML is 240 KB with 6 render-blocking scripts and a 3 MB hero image.
- **Why:** Phones on slow networks wait seconds before anything paints, and visitors leave before the offer appears.
- **Solution:**
  ```html
  <link rel="preload" as="image" href="hero.webp">
  <script src="app.js" defer></script>
  <img src="hero.webp" width="1200" height="630" alt="…" fetchpriority="high">
  ```
- **Steps:**
  1. Compress/resize the hero and preload it; lazy-load images below it.
  2. Add defer to head scripts; remove any widget nobody uses.
  3. Re-audit (`page-weight`, `render-blocking` pass) and re-run PageSpeed.
- **Verify:** Audit speed checks pass and PageSpeed LCP improves on the same device profile; confirm nothing visual broke on a real phone.

## Safety
Never fake speed by hiding content from crawlers or serving a different page to bots. Faster helps users and rankings; it guarantees neither.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
