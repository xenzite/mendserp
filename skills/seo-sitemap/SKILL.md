---
name: seo-sitemap
description: "XML sitemap creation and hygiene: what belongs in it, index sitemaps, lastmod honesty, submission to search consoles. Use when sitemap.xml is missing, stale, or full of junk URLs."
---
# Sitemap setup and repair

## When to use
sitemap.xml is missing, lists deleted/redirected/noindex URLs, or the user asks how to submit the site to Google/Bing.

**Ask for first:** Site base URL and the list of page types that should be indexed (products, posts, locations). Confirm which sections must stay out (admin, cart, search results).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <url|file|dir> --base <site-url>
   node scripts/audit.mjs <site-url> --crawl --max-pages 500   # BFS crawl proves sitemap URLs are fetchable + indexable
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit first: `sitemap` tells you presence, `--crawl` proves the listed URLs actually load. Fetch `/sitemap.xml` yourself and read it — presence is not correctness.
4. Keep only canonical, indexable, 200-status URLs. Remove redirects, 404s, noindex pages, parameter/filter variants, and staging hosts.
5. If missing, preview `node scripts/fix.mjs <dir> --base <site-url>`: with `--base` it generates sitemap.xml from the folder's HTML pages. Review the generated list before `--write`; delete anything that should not be indexed.
6. Large sites: split by type (products/posts/pages) under a sitemap index, each file under 50,000 URLs / 50 MB. Set `lastmod` only when content really changed — fake fresh dates teach crawlers to ignore it.
7. Reference the sitemap in robots.txt (`Sitemap: https://…/sitemap.xml`), then submit the same URL in Google Search Console and Bing Webmaster Tools; re-check 'Discovered' vs 'Indexed' a week later.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `sitemap`, `robots-txt`, `canonical-match`, `indexable`, `broken-internal-links`.
- **Crawl checks (`--crawl`):** `sitemap-deep` (index recursion, duplicates, cross-host/http entries, lastmod validity, priority/changefreq) plus per-URL proof that listed pages return 200, are not redirected/noindex/robots-blocked, and are not orphans.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** lastmod honesty (does the date match a real change?), console submission status, coverage of new pages (is generation automatic?).

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** sitemap.xml lists 300 URLs, but 80 are old `?sort=price` variants and 20 return 404.
- **Why:** Crawlers waste visits on junk, and the real pages compete with their own filtered duplicates.
- **Solution:**
  ```xml
  <url><loc>https://example.com/products/leather-wallet</loc><lastmod>2026-12-20</lastmod></url>
  ```
- **Steps:**
  1. Regenerate the sitemap from canonical product/page URLs only.
  2. Delete or redirect the 404s at the source; do not just hide them from the sitemap.
  3. Resubmit in Search Console and Bing Webmaster, then crawl-audit to confirm every listed page loads.
- **Verify:** `--crawl` fetches the sitemap pages without failures; consoles report the sitemap read successfully with a sensible discovered count.

## Safety
A sitemap is a hint, not an indexing order — listing a page never guarantees it will be indexed or ranked. Never list private/admin URLs.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
