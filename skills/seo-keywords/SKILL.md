---
name: seo-keywords
description: "Keyword research and one-page-per-intent mapping without paid tools: query mining, intent classes, cannibalisation fixes. Use before writing or restructuring pages."
---
# Keyword and intent mapping

## When to use
The user asks what phrases to target, two pages compete for one phrase, or a new section needs a page map.

**Ask for first:** Business/services, service area, and any Search Console query export. Without console data, start from customer language: calls, messages, reviews, FAQs.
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
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Run the built-in suggestions first: `node scripts/intel.mjs keywords <dir> [--search gsc-queries.csv]` (or `audit --keywords`) — keyword suggestions with intent/priority/evidence from the site's own pages, a content plan, per-page primary keyword + problems + next action, and cannibalization. With the user's Search Console/Bing CSV it merges their real impressions/position and flags real queries no page targets. It never invents search volume; say demand is not measured when no export was supplied.
4. Collect candidate phrases from Search Console queries, search-box autocomplete, 'People also ask', competitor page topics, and the words customers actually use. No volume numbers exist without a tool — label demand as observed/estimated, never invent figures.
5. Classify intent: buy (price, near me, order), compare (vs, best, review), learn (how, what, why), navigate (brand). One primary intent per page; supporting phrases become H2s, not new pages.
6. Map each intent to exactly one URL: keep, merge (301 the weaker into the stronger), or create. Write the map as a table the user can check: phrase → intent → URL → title draft.
7. Apply title/H1/meta changes page by page, add internal links from related pages with natural anchors, then re-audit for duplicates.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `title`, `h1`, `duplicate-titles`, `duplicate-descriptions`, `internal-links`, `word-count`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Real query demand and positions (Search Console), seasonality, local modifiers, competitor coverage per phrase, conversion value per intent.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Two blog posts both target 'leather wallet price in bangladesh' with near-identical titles.
- **Why:** The pages split clicks and links, and search engines must guess which to show — often neither wins.
- **Solution:**
  ```text
  Keep:  /blog/leather-wallet-price  (stronger, more links)
  Merge: /blog/wallet-dam-koto -> 301 to the kept page
  Add:   price table + delivery section from the merged post
  ```
- **Steps:**
  1. Move any unique useful sections into the kept page.
  2. 301-redirect the merged URL and update internal links to the kept page.
  3. Re-audit: duplicate-title check passes; watch the kept page's queries in Search Console.
- **Verify:** One URL per intent in the map; no duplicate titles; the kept page starts collecting the queries both pages used to split.

## Safety
Never stuff phrases, buy fake traffic, or quote search volumes you do not have. Targeting a phrase never guarantees ranking for it.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
