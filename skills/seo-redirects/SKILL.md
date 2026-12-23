---
name: seo-redirects
description: "Safe URL changes: 301 vs 302, chains and loops, migration maps, redirecting deleted pages. Use for redesigns, domain moves and deleted content."
---
# Redirect planning and repair

## When to use
URLs are changing (redesign, platform move, renamed products) or old links land on 404s and chains.

**Ask for first:** Old URL list (sitemap/console export), new URL structure, and which pages have traffic/links. Never plan a migration from memory.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <site-url> --crawl --max-pages 500   # BFS crawl: status + redirect chain/loop per URL
   node scripts/audit.mjs <dir> --base <site-url>   # broken-internal-links in the new build
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Inventory first: export current URLs from the sitemap and Search Console top pages. Every old URL with traffic, links, or bookmarks needs a destination or a deliberate 410/404 decision.
4. Map one-to-one where possible: old page → closest equivalent new page (same intent), 301 permanent. Home-page dumping ('everything redirects to /') is treated as a soft 404 — avoid it.
5. Use 302/307 only for genuinely temporary moves (maintenance, A/B). For domain/protocol/host changes, redirect in a single hop: http://www → https://apex directly, no chain.
6. Update internal links, canonicals, sitemap and hreflang to the new URLs — redirects are for external arrivals, not a substitute for fixing your own links.
7. Test the map: fetch a sample of old URLs, confirm 301 → correct new page in one hop, no loops. Keep redirects at least a year; re-audit the new site.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `broken-internal-links`, `canonical`, `canonical-match`, `sitemap`, `indexable`, `https`.
- **Crawl checks (`--crawl`):** `crawl-redirects` and `crawl-status` report every chain (>1 hop), loop and error URL with hop-by-hop evidence; re-crawl after deploying the map to prove one-hop landings.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** traffic/link value per URL, console change-of-address, redirect performance cost.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** `/old-wallet` → `/wallet` → `/products/wallet` (two hops), and a deleted offer page redirects to the homepage.
- **Why:** Chains slow crawlers and users and can drop signals; homepage dumping wastes the deleted page's links entirely.
- **Solution:**
  ```text
  301  /old-wallet   -> /products/wallet   (direct, one hop)
  301  /eid-offer    -> /products          (closest live equivalent)
  ```
- **Steps:**
  1. Collapse the chain so every old URL points straight at the final URL.
  2. Repoint the deleted offer to the nearest equivalent category.
  3. Fetch each old URL and confirm one 301 to a live, relevant page.
- **Verify:** Sampled old URLs land in one hop on relevant pages; audit shows no broken internal links to redirected URLs.

## Safety
Never redirect unrelated pages to manipulate rankings, and never delete a redirect map during a migration. Redirects preserve signals; they guarantee no position.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
