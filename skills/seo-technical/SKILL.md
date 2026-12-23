---
name: seo-technical
description: "Crawlability and indexability audit: robots.txt, canonicals, HTTPS, status codes, sitemap and broken links. Use when pages are not indexed or a technical SEO check is requested."
---
# Technical SEO audit

## When to use
A page is missing from search, a migration just shipped, or the user asks for a technical/crawl/indexing check. Not for writing content (use seo-content).

**Ask for first:** Site URL or built folder, plus the production base URL. Ask which pages *must* be indexed if the user has a priority list.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <site-url> --crawl --max-pages 500   # BFS crawl: sitemap seed + internal links
   node scripts/audit.mjs <dir> --base <site-url>   # local build folder
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the whole site, not one page: technical faults (a blocked folder, a wrong canonical host) repeat on every URL.
4. Sort failures blocker-first: `robots-crawlers` and `indexable` before `canonical`/`canonical-match`, then `sitemap`, `https`, `broken-internal-links`, then the rest. A page that cannot be crawled cannot rank, however good its title is.
5. For each blocker, open the actual file (`robots.txt`, the page `<head>`) and confirm the report before editing; staging `Disallow: /` copied to production is the classic cause.
6. Preview deterministic repairs with `node scripts/fix.mjs <dir> --base <site-url>` (dry-run). It only creates missing robots.txt/sitemap.xml/llms.txt and head tags on the entry page — it never rewrites an existing robots.txt, so unblocking a crawler is a manual edit you show as a diff.
7. Apply only after approval, deploy, then re-audit the live URL and confirm the blocker checks flip to pass.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `robots-txt`, `robots-crawlers`, `indexable`, `canonical`, `canonical-match`, `sitemap`, `https`, `broken-internal-links`, `hreflang`, `page-weight`, `render-blocking`.
- **Crawl checks (`--crawl`):** `crawl-status`, `crawl-redirects` (chains/loops), `crawl-indexability` (robots/noindex/X-Robots-Tag contradictions), `crawl-canonical-chain`, `crawl-orphans`, `crawl-compression`, `sitemap-deep`, `robots-deep`, `schema-deep` — per-URL evidence table + Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify. Robots is respected; the SSRF guard refuses private/metadata targets (`--allow-private` only for the user's own dev server).
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** server logs, Search Console Coverage/Page indexing report, crawl budget on very large sites.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** robots.txt contains `Disallow: /` under `User-agent: *` on production.
- **Why:** Every compliant crawler, Googlebot and Bingbot included, is told to stay out, so pages are dropped or never discovered.
- **Solution:**
  ```text
  User-agent: *
  Allow: /
  
  Sitemap: https://example.com/sitemap.xml
  ```
- **Steps:**
  1. Open `robots.txt` at the site root (the deployed file, not only the repo copy).
  2. Replace the blanket `Disallow: /` with the lines above, keeping any deliberate blocks for admin/search paths.
  3. Deploy, then open `https://example.com/robots.txt` in a browser to confirm the live file changed.
- **Verify:** Re-run the crawl audit: `robots-crawlers` passes; then request indexing for one key URL in Search Console and watch it move out of 'Blocked by robots.txt'.

## Safety
Never remove a robots block that protects admin, checkout, or staging areas without asking what it was for. No audit score guarantees indexing or ranking.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
