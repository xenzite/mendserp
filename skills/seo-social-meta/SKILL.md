---
name: seo-social-meta
description: "Share-preview fixes: og:title/description/image, Twitter cards, image sizing, preview testing. Use when shared links look broken or blank."
---
# Social sharing meta (Open Graph)

## When to use
Links shared to Facebook/WhatsApp/X show no image, wrong title, or a cropped mess.

**Ask for first:** Page URL(s) and a real share image (1200×630 recommended) the user owns. Confirm the brand name/handle to use.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Ranklume repo root (in Claude Code, prefix paths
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
3. Audit: `open-graph` requires og:title + og:description + og:image together; `twitter-card` is checked separately. Note which piece is missing per template.
4. Preview `node scripts/fix.mjs <dir> --base <site-url>`: it can add og:title/og:description from existing title/meta, og:type and twitter:card — but og:image stays MANUAL because Ranklume will not invent an image URL. Supply a real, absolute, publicly reachable image.
5. Write share copy for humans, not keyword lists: og:title can differ slightly from the SEO title; keep the promise the page keeps. One og:image per page type; products/articles deserve their own.
6. Image rules: 1200×630, under ~5 MB, no tiny text, important content centred (platforms crop differently). Absolute https URL, not relative, not behind login.
7. Re-audit, then test the live URL in Facebook Sharing Debugger / X Card Validator and by sending it to yourself on WhatsApp. Platforms cache — use their re-scrape button after changes.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `open-graph`, `twitter-card`, `title`, `meta-description`, `canonical`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** og:image dimensions/weight, platform cache state, per-page vs site-wide images, structured article/product og types, handle attribution.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Shared product links show the site logo and the title 'Home' with no price or photo.
- **Why:** The preview gives no reason to tap, so shares earn a fraction of the clicks they should.
- **Solution:**
  ```html
  <meta property="og:title" content="Leather Wallet — ৳850">
  <meta property="og:description" content="Full-grain leather, 6 card slots, cash on delivery.">
  <meta property="og:image" content="https://example.com/img/wallet-og.jpg">
  <meta name="twitter:card" content="summary_large_image">
  ```
- **Steps:**
  1. Add the tags in the product template from real product data.
  2. Upload a 1200×630 image and use its absolute https URL.
  3. Re-audit (`open-graph` passes), then re-scrape in the Sharing Debugger.
- **Verify:** Audit social checks pass and a fresh share preview shows the right title, text and image.

## Safety
Never use someone else's image or a misleading preview (fake price/discount) to bait clicks. Good previews earn taps; they guarantee no ranking.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
