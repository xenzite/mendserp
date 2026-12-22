---
name: seo-hreflang
description: "Language/region targeting with hreflang: valid codes, reciprocal links, x-default, canonical interplay. Use for multilingual or multi-country sites."
---
# Hreflang and multilingual SEO

## When to use
The site has language versions (e.g. Bangla + English) and the wrong version shows in search, or hreflang errors appear in Search Console.

**Ask for first:** The full list of language/region versions and one example URL per version. Confirm which version is the fallback for unmatched visitors.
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
3. Audit one page from each language version; the `hreflang` check flags invalid codes, but reciprocity must be verified by reading every version's `<head>`.
4. Use valid codes only: language (`bn`, `en`) or language-region (`en-gb`, `bn-bd`). `en-UK` and `bn_BD` are invalid. URLs must be absolute.
5. Every version must list *all* versions including itself, identically. One missing return link invalidates the pair — generate the block from one template/data source, never by hand per page.
6. Add `x-default` pointing at the language-picker or global version. Keep canonical self-referencing per language; never canonicalise the Bangla page to the English one.
7. Set `<html lang>` to match each version, translate title/meta/H1 fully (not only body text), then re-audit each version.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `hreflang`, `lang`, `canonical`, `canonical-match`, `title`, `meta-description`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Reciprocity across all versions, sitemap-based hreflang for large sites, geo-redirect behaviour (never force-redirect crawlers), translated URL slugs, currency/region content differences.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The English page links to the Bangla version, but the Bangla page has no hreflang tags back.
- **Why:** Search engines ignore one-way hreflang, so Bangladeshi searchers may keep getting the English page.
- **Solution:**
  ```html
  <link rel="alternate" hreflang="bn" href="https://example.com/bn/wallet">
  <link rel="alternate" hreflang="en" href="https://example.com/en/wallet">
  <link rel="alternate" hreflang="x-default" href="https://example.com/en/wallet">
  ```
- **Steps:**
  1. Paste the identical block into both versions (and every other language version).
  2. Confirm each canonical points to its own language URL.
  3. Re-audit both URLs; `hreflang` passes and codes read `bn, en, x-default`.
- **Verify:** Both versions pass the audit and Search Console's International Targeting errors clear over the following crawls.

## Safety
Hreflang swaps which version is shown; it does not create rankings in a new country by itself. Never machine-translate legal/pricing pages without human review.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
