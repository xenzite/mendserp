---
name: seo-plan
description: "Turn audit findings into a prioritised 30-60-90 day SEO plan with owners and effort. Use when the user asks where to start or wants a roadmap."
---
# SEO action plan (30-60-90)

## When to use
The audit shows many failures and the user asks 'what first?', or a new site needs a launch-to-growth roadmap.

**Ask for first:** Site URL/folder, business goal (calls, orders, signups), hours per week the user can spend, and any deadline (launch, season, campaign).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Ranklume repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <dir> --base <site-url> --out baseline-report.md
   node scripts/audit.mjs <site-url> --crawl --json > baseline.json
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Baseline first: save the report and JSON with the date. Every later claim of progress is measured against this file (see seo-drift).
4. Bucket findings: Blockers (crawl/index/canonical) → Template fixes (schema, alt, meta patterns) → Content (intent pages, gaps) → Authority (links, reviews, profiles) → Measurement (consoles, analytics).
5. Sequence into 30 days (blockers + consoles + sitemap submission), 60 days (templates + top-10 money pages), 90 days (content gaps + link earning + review routine). Size each item S/M/L against the user's real weekly hours.
6. Give every item an owner, a done-definition, and its verify step (which check flips, which console report moves). End with the next 3 steps only — a 90-day list with no first step helps nobody.
7. Re-audit at each milestone, show before/after bars, and re-plan honestly if a milestone slipped.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** Full audit; `topFixes` ordering (weight × pages affected) seeds the priority list.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Business priorities, seasonality, developer availability, budget, existing console/analytics data, competitor moves during the quarter.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The report lists 18 failures and the user wants to start by rewriting blog posts.
- **Why:** robots.txt blocks Bingbot and every product lacks schema — content work cannot pay off while crawlers and templates are broken.
- **Solution:**
  ```text
  Days 1-30: unblock crawlers, submit sitemaps, verify consoles
  Days 31-60: product template (schema, alt, meta), top-10 pages
  Days 61-90: 4 gap articles, supplier links, review routine
  ```
- **Steps:**
  1. Fix blockers this week and re-audit to prove them gone.
  2. Batch template fixes into one deploy, then spot-check three pages.
  3. Publish content only after the pages it links to are indexable and fast.
- **Verify:** Each milestone ends with a saved re-audit; bars rise and the remaining list shrinks — or the plan is revised with reasons, not excuses.

## Safety
A plan is a sequence of work, not a promise of position, traffic, or revenue by day 90. Never pad it with black-hat shortcuts to look faster.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
