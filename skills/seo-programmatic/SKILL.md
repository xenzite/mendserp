---
name: seo-programmatic
description: "Template pages at scale without thin-content traps: data quality, unique value per page, indexation control. Use for location/category/combination page sets."
---
# Programmatic SEO guardrails

## When to use
The site generates many similar pages (city × service, product variants, directories) and the user wants them indexed safely.

**Ask for first:** The dataset behind the pages, how many URLs exist, and what unique information each page can honestly show.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Ranklume repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <dir> --base <site-url> --json > programmatic.json   # sample: folder audit caps at 100 pages
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit a sample across the set (folder audit caps at 100 pages — sample each template/region) and read duplicate-title/description results: identical meta across hundreds of pages is the first warning.
4. Apply the uniqueness test per page: if swapping the city/product name makes two pages interchangeable, they are thin duplicates. Each indexed page needs real unique value — local prices, stock, reviews, photos, data, or expert notes.
5. Index only combinations with genuine demand and data; `noindex` the long tail (still crawlable for links) instead of flooding the sitemap. Keep the sitemap to indexed, canonical URLs only.
6. Build hub pages (region/category indexes) with internal links down to the set, so pages are discoverable without relying on the sitemap alone.
7. Roll out in batches, watch Search Console coverage and impressions per batch, and stop/merge sets that earn nothing. Re-audit each batch.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `duplicate-titles`, `duplicate-descriptions`, `title`, `meta-description`, `word-count`, `canonical`, `indexable`, `internal-links`, `sitemap`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Per-page data uniqueness, demand per combination, crawl/index coverage by section, internal-link depth, doorway-page risk, dataset freshness.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** 500 'service in {city}' pages differ only by the city name; titles and descriptions are identical templates.
- **Why:** Search engines treat near-identical doorway pages as low value and may index few or none, wasting crawl on the rest.
- **Solution:**
  ```text
  Index:  cities with real staff/prices/reviews (unique blocks)
  Noindex: cities with no unique data yet
  Hub:    /areas/ linking only to indexed city pages
  ```
- **Steps:**
  1. Add unique local facts (price, timing, reviews, photos) to priority cities.
  2. Noindex the empty combinations and remove them from the sitemap.
  3. Re-audit a sample: duplicates gone on indexed pages; monitor coverage.
- **Verify:** Indexed set passes duplicate checks, each page shows unique value, and console coverage grows without a thin-content collapse.

## Safety
Never generate pages for places/services the business does not serve, or spin text to fake uniqueness. Scale never guarantees indexation.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
