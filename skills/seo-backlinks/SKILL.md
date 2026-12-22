---
name: seo-backlinks
description: "Honest link earning and toxic-link triage: relevance, anchors, referring domains, disavow caution. Use when authority is low or suspicious links appear."
---
# Backlink and authority review

## When to use
The site has few links, a competitor outranks it on authority, or spammy links appeared and the user is worried.

**Ask for first:** Site URL, main competitors, and any link export the user has (Search Console Links report is free). Mendserp cannot see the link graph — say so plainly.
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
   per-engine readiness) and lead with the Authority bar, e.g.
   `Authority ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the site first: links to a blocked, canonicalised-away, or broken page are wasted. Fix `robots-crawlers`, `indexable`, `canonical-match` and `broken-internal-links` before chasing new links.
4. Review the user's Search Console / Bing link export: count referring *domains* (not raw links), note relevance (same topic/country beats random directories), anchor-text variety, and links pointing at 404 pages (redirect those to the closest live page).
5. Build an earn-list from real assets: suppliers, partners, local press, community/sponsor pages, a genuinely useful guide or tool people cite, broken-link outreach where your page truly replaces the dead one.
6. Triage toxic links conservatively: most spam is ignored by search engines. Recommend disavow only for clear manipulative patterns (paid networks, hacked-site links) and explain it is hard to undo.
7. Agree a monthly cadence the user can sustain, then re-audit target pages so new links land on indexable, fast, well-linked pages.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `external-links`, `open-graph`, `twitter-card` (Authority bar), plus target-page `indexable`, `canonical-match`, `broken-internal-links`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Referring domains, link relevance and placement, anchor distribution, competitor link gaps, brand mentions without links, link velocity and lost links — all from console/third-party exports, not the audit.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** A supplier's website mentions the shop by name but does not link, and 40 old blog links point to a deleted `/offers` page.
- **Why:** Unlinked mentions pass no authority, and links to a 404 pass none either — both are free wins already earned.
- **Solution:**
  ```text
  Hi [Name], thanks for listing us on your stockists page.
  Could you link our name to https://example.com/ so customers can find our hours?
  ```
  ```text
  301 redirect: /offers  ->  /products  (closest live equivalent)
  ```
- **Steps:**
  1. Send the polite link request to real partners/suppliers (one email each, no mass blast).
  2. Add the redirect for the deleted page, or restore an equivalent page.
  3. Re-check the Links report next month for the new referring domain.
- **Verify:** Referring-domain count grows from relevant sites; no important inbound link lands on a 404.

## Safety
Never buy links, join link networks, spam comments/forums, or promise a DA/DR score or ranking jump. Disavow is a last resort, explained before use.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
