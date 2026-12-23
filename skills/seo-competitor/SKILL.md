---
name: seo-competitor
description: "Side-by-side comparison of your site versus named competitors: scores, content gaps, template strengths. Use when a rival outranks the user."
---
# Competitor SEO comparison

## When to use
The user names a competitor who ranks above them and asks why, or wants a gap analysis before a redesign.

**Ask for first:** Your URL/folder plus 1–3 competitor URLs and the phrases that matter. Only public pages are examined — no scraping behind logins, no copying their text/design.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <your-url> --json > mine.json
   node scripts/audit.mjs <competitor-url> --json > rival.json
   # repeat per competitor; compare check-by-check, not just totals
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the same page type on each site (their product page vs your product page), same day, and save the JSON so the comparison is reproducible.
4. Present the visual percent bars side by side first (overall + Technical/Content/Authority/AI-search per site), then a check table: where they pass and you fail is your fix list; where both fail is nobody's advantage.
5. Read their winning page for *coverage*, not wording: which questions, specs, photos, prices, FAQs does it answer that yours does not? List gaps as topics to cover in your own words.
6. Separate copyable hygiene (schema, alt text, internal links) from earned advantages (brand, reviews, backlinks, age) so the user sees what a weekend fixes and what takes months.
7. Turn gaps into a prioritised plan (see seo-plan), fix your template-level failures with the fix dry-run, and re-audit both sites after deploy.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** All checks, compared per page type; especially `schema-types`, `word-count`, `internal-links`, `image-alt`, `title`, `meta-description`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Their backlink profile, review counts, content publishing rate, keyword footprint, pricing/offer strength — from public observation and the user's own console data, labelled as estimates.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The rival product page passes schema, alt text and internal links; yours fails all three and has half the words.
- **Why:** Their page is easier for search engines to understand and answers more buyer questions, so it wins ties.
- **Solution:**
  ```text
  Gap list (write your own version of each):
  - Product schema with true price/availability
  - Size guide + delivery/returns sections
  - Links to 4 related products
  ```
- **Steps:**
  1. Add the missing sections using your own product facts and photos.
  2. Add schema/alt/internal links in the template so every product benefits.
  3. Re-audit both pages and show the bars closing.
- **Verify:** Your Content/AI-search bars match or beat the rival's on that template; remaining gaps are listed as earned (links/reviews), not code.

## Safety
Never copy competitor text, images, reviews, or design, and never bad-mouth or sabotage them. A higher checklist score does not guarantee outranking an established brand.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**

**v1.0:** crawl both sites (`audit <url> --crawl --json > x.json`), then `node scripts/intel.mjs compare you.json rival.json` for head-to-head gaps/wins and schema-type gap.
