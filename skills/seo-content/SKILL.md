---
name: seo-content
description: "Content quality and intent review: titles, descriptions, headings, depth, uniqueness and E-E-A-T signals. Use when a page ranks poorly or content needs improving."
---
# Content SEO review

## When to use
A page gets impressions but few clicks, reads thin, or the user asks 'is my content good enough to rank?'.

**Ask for first:** The page URL/file and the search phrase the user wants it to answer. If they cannot name the phrase, agree one primary intent before judging the text.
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
3. Audit the page, then read it yourself top to bottom — the script counts words and headings, only a reader can judge whether the intent is actually answered.
4. Check one page = one intent: title, H1 and first paragraph should promise the same answer the searcher typed. Flag pages competing with a sibling page for the same phrase.
5. Work the failed checks in order: `title`/`title-length`, `meta-description` length, single `h1`, `heading-order`, `word-count` (thin below ~300 words is a warning, not a law), duplicate title/description across the site.
6. Add experience signals the user can honestly supply: who wrote it, first-hand photos/results, dates updated, sources cited. Ask for facts; never invent credentials, results, or quotes.
7. Rewrite only with the user's facts, keep their voice, then re-audit and compare the Content bar before/after.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `title`, `title-length`, `meta-description`, `meta-description-length`, `h1`, `heading-order`, `word-count`, `internal-links`, `external-links`, site-wide `duplicate-titles`, `duplicate-descriptions`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Search intent match, factual accuracy, originality versus competitors, readability for the real audience, author expertise, freshness of dates and prices.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Title is 'Home' and the page has 140 words with no H2 sections.
- **Why:** Search engines and readers cannot tell what the page answers, so it matches no query well and earns no click.
- **Solution:**
  ```html
  <title>Handmade Leather Wallets in Dhaka — Prices & Delivery</title>
  <meta name="description" content="Full-grain leather wallets made in Dhaka. See prices, sizes and cash-on-delivery areas, and order in two minutes.">
  ```
- **Steps:**
  1. Write the title as: main topic + place/detail + benefit, 10–60 characters.
  2. Write a 50–160 character description that sells the click with a real detail (price, area, time).
  3. Add H2 sections answering the next three questions a buyer asks (price, delivery, returns).
- **Verify:** Re-audit: title, description, heading and word-count checks pass; read the result aloud — if it sounds like an ad for someone else's business, rewrite.

## Safety
Never fabricate reviews, statistics, author bios, or 'best/#1' claims. Better content improves your chances; it never guarantees a position.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**

**v1.0:** `node scripts/intel.mjs content <dir>` — near-duplicate shingles, cannibalization, thin content, readability, direct-answer score, entities, E-E-A-T signals.
