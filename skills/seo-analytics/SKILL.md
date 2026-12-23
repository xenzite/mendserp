---
name: seo-analytics
description: "Measure SEO honestly: Search Console, Bing Webmaster and analytics setup, query/page reporting, before-after comparisons. Use when the user asks if SEO is working."
---
# Search analytics and measurement

## When to use
The user cannot tell whether changes helped, consoles are not set up, or reports are being read wrong (averages, vanity metrics).

**Ask for first:** Site URL, whether Search Console/Bing/analytics exist and who owns them. Never ask for passwords — the owner grants access or shares exports.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <site-url> --crawl --json > audit-YYYY-MM-DD.json   # dated baseline to compare later
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Save a dated audit baseline first; without it, 'improvement' is opinion. Note the deploy date of every significant change next to it.
4. Set up free measurement: Google Search Console (domain property), Bing Webmaster Tools (import from Google), and a privacy-respecting analytics tool if the user wants visit/conversion data. Submit sitemap.xml in both consoles.
5. Teach the four numbers that matter: impressions (seen), clicks, CTR (title/meta quality), average position (direction only — it averages many queries). Segment by page and query; never judge by one keyword on one day.
6. Compare like with like: 28 days vs previous 28, same weekday mix, note seasonality (Eid, sales, exams) before crediting or blaming SEO work.
7. Report monthly: bars before/after, top gaining/losing pages and queries, conversions if tracked, next 3 actions. Flag tracking breakage (zero data after a redesign) immediately.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** Audit score/readiness over time; `indexable`, `sitemap`, `robots-crawlers` explain coverage changes.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Console impressions/clicks/CTR/position, indexed-page counts, analytics sessions/conversions, call/order tracking, annotation of site changes.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Traffic 'dropped' the week after fixes, but the comparison is 7 days including a holiday versus a normal week.
- **Why:** Short, season-skewed windows manufacture fake drops and fake wins, leading to undoing good work.
- **Solution:**
  ```text
  Compare: last 28 days vs previous 28 days
  Segment: by page, then by query
  Note: holidays, price changes, stock-outs, deploys
  ```
- **Steps:**
  1. Export the 28-vs-28 page and query tables from Search Console.
  2. Mark which changed pages gained/lost impressions and clicks.
  3. Decide the next 3 actions from losers with high impressions, not from one keyword.
- **Verify:** A dated baseline + monthly 28-day comparison exists; every claim in the report traces to a console export or audit file.

## Safety
Never fabricate traffic/ranking numbers, buy fake visits, or install tracking that collects personal data without consent. Measurement shows direction; it guarantees no outcome.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**

**v1.0:** export Search Console Queries/Pages or Bing Keywords CSV, then `node scripts/intel.mjs search queries.csv --previous last-month.csv` for priority list, striking distance, CTR gap and decay.
