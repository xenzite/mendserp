---
name: seo-mobile
description: "Mobile-first readiness: viewport, tap targets, readable text, no horizontal scroll, mobile content parity. Use when most visitors are on phones."
---
# Mobile SEO and usability

## When to use
Most traffic is mobile (the usual case), the site zooms/scrolls sideways on phones, or Google indexes the mobile version differently.

**Ask for first:** Live URL and, if possible, the user's own phone model. Test at ~360px width, the common Android size.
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
3. Audit: `viewport` must exist and be `width=device-width, initial-scale=1`. The fix script can add it to the entry page — preview with the dry-run first.
4. Open the page at phone width yourself: no horizontal scrolling, body text ≥16px, buttons/links at least ~44px tall with spacing, nothing important hidden behind hover.
5. Mobile parity: the mobile version must contain the same text, headings, schema and internal links as desktop — Google indexes mobile-first, so content hidden on mobile is content that does not rank.
6. Keep the money actions one thumb-tap away: call/WhatsApp/order buttons visible, forms short, autofill-friendly input types (`type=tel`, `type=email`).
7. Check popups: no full-screen interstitial covering content on arrival. Re-audit and re-check on a real device before calling it done.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `viewport`, `page-weight`, `render-blocking`, `image-dimensions`, `title`, `meta-description`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Tap-target size/spacing, font sizes, horizontal overflow, interstitials, mobile/desktop content parity, real-device rendering, touch form usability.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** No viewport tag: the desktop layout is shrunk onto phones, text unreadable without pinch-zoom.
- **Why:** Mobile visitors bounce, and mobile-first indexing judges the page by this broken version.
- **Solution:**
  ```html
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ```
  ```css
  img{max-width:100%;height:auto} body{font-size:16px}
  ```
- **Steps:**
  1. Add the viewport tag (fix dry-run shows it; approve, then --write).
  2. Make images/tables fluid and raise small text/buttons to tappable sizes.
  3. Re-audit (`viewport` passes) and scroll the whole page on a phone.
- **Verify:** No sideways scroll, readable text, tappable buttons at 360px; audit mobile-related checks pass.

## Safety
Never serve a stripped 'mobile SEO version' with less content, and never block mobile crawlers. Usability fixes support rankings; they do not guarantee them.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
