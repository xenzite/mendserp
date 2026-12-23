---
name: seo-internal-links
description: "Site architecture through internal links: hubs, orphans, anchor text, click depth, broken-link repair. Use when important pages are buried or unlinked."
---
# Internal linking structure

## When to use
Important pages get no internal links, everything links only from the menu/footer, or broken internal links pile up.

**Ask for first:** Site folder or URL, plus the 5–10 pages that matter most (money pages). Folder audit gives broken-link detection against real files.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <dir> --base <site-url>   # broken-internal-links needs the folder/file set
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the folder: note `broken-internal-links` (exact URLs), `internal-links` counts per page, and which money pages receive few or no in-content links.
4. Find orphans: pages in the sitemap/folder that no other page links to. Either link them from a relevant hub/article, or admit they should not exist (merge/noindex).
5. Build hubs: one strong page per topic linking down to subpages, subpages linking back up and sideways to siblings — with descriptive, varied anchor text, never the same exact-match anchor everywhere.
6. Fix broken links at the source (update the href) rather than only redirecting; redirect when the target moved permanently and external links exist.
7. Keep money pages within ~3 clicks of the homepage. Re-audit: broken count zero, money pages linked from relevant content, not only the footer.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `internal-links`, `broken-internal-links`, `external-links`, `sitemap`, `canonical-match`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Orphan pages, click depth, anchor-text distribution, hub/spoke structure, footer/menu over-reliance, link equity to money pages.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The best-selling product is linked only from a footer list; three blog posts link to a deleted `/old-guide`.
- **Why:** Crawlers and readers get weak signals about what matters, and broken links waste visits and trust.
- **Solution:**
  ```html
  <p>New to leather care? Read our <a href="/blog/leather-care-guide">leather wallet care guide</a>, then see <a href="/products/wallet">sizes and prices</a>.</p>
  ```
- **Steps:**
  1. Add in-content links from the 3 most relevant articles to the product.
  2. Update the three broken hrefs to the live guide URL.
  3. Re-audit the folder: `broken-internal-links` passes.
- **Verify:** Zero broken internal links; every money page has relevant in-content links; no sitemap page is orphaned.

## Safety
Never hide links, buy internal-link schemes across sites you control to manipulate rankings, or stuff anchors. Structure helps discovery; it guarantees no position.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**

**v1.0:** `node scripts/intel.mjs graph <dir> --base <site-url> --map link-map.html` computes in/out links, depth, orphans, iterative link score and anchor quality, and renders a visual map. Internal-link suggestions for orphan/deep pages: `node scripts/intel.mjs fix-plan <dir> --base <site-url>`.
