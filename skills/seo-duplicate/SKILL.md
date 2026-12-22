---
name: seo-duplicate
description: "Find and resolve duplicates: identical titles/descriptions, copied pages, parameter and print variants, canonical choices. Use when pages compete with themselves."
---
# Duplicate content cleanup

## When to use
Duplicate titles/descriptions in the report, copied product text, or URL variants (?sort, /print, trailing slash) all indexed.

**Ask for first:** Site folder (site-wide duplicate checks need multiple pages) and base URL; note any deliberate duplicates (e.g. syndicated posts).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <dir> --base <site-url>
   node scripts/audit.mjs <site-url> --crawl
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the whole site: `duplicate-titles` and `duplicate-descriptions` name the exact pages. Group duplicates by cause before fixing: template default, copied content, or URL variants.
4. Template defaults: generate title/meta from real page attributes (name, place, price) so uniqueness is automatic, then spot-check five pages.
5. True duplicate pages: pick the strongest URL (links, traffic, completeness), merge unique material into it, 301 the rest, update internal links and sitemap.
6. URL variants (parameters, print, AMP, trailing slash, http/https, www/non-www): one canonical version, self-referencing canonical on it, variants canonicalise or redirect to it — consistently, everywhere.
7. Re-audit the site: duplicates zero, canonical-match passing on sampled variants.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `duplicate-titles`, `duplicate-descriptions`, `canonical`, `canonical-match`, `title`, `meta-description`, `indexable`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Near-duplicate body text, scraped/copied content, parameter handling in consoles, hreflang vs duplicate confusion, syndication canonicals.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** 40 products share the description 'Best quality product. Order now.' and both www and non-www versions are indexed.
- **Why:** Search engines must guess which copy to rank, splitting signals; identical snippets also kill click-through.
- **Solution:**
  ```html
  <link rel="canonical" href="https://example.com/products/leather-wallet">
  <meta name="description" content="Brown full-grain leather wallet, 6 card slots, ৳850 with cash on delivery.">
  ```
- **Steps:**
  1. Generate descriptions from product attributes in the template.
  2. Redirect non-www → www (or the reverse) in one hop; canonicals use the chosen host.
  3. Re-audit site-wide until duplicate checks pass.
- **Verify:** Duplicate title/description checks pass; one host/version indexed per page.

## Safety
Never spin copied text to disguise duplication or canonicalise unrelated pages together. Cleanup consolidates signals; it guarantees no ranking.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
