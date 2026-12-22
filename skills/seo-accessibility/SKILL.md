---
name: seo-accessibility
description: "Accessible structure search engines understand: heading order, alt text, link text, lang, labels, contrast. Use for inclusive fixes with SEO upside."
---
# Accessibility that also helps SEO

## When to use
The user wants the site usable with screen readers/keyboard, or headings/alt/link text are a mess.

**Ask for first:** Page URL or folder. If the audience includes screen-reader or low-vision users, say so — it changes priorities, not just scores.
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
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit and collect the structural failures: `heading-order` skips, `image-alt` gaps, missing `lang`, single-`h1` problems. These are exactly the signals both assistive tech and crawlers parse.
4. Fix the outline: one H1, H2 for sections, H3 under them — never choose a heading level for its font size; style with CSS instead.
5. Link text must make sense alone: 'See wallet prices' not 'click here'. Buttons need labels; form inputs need `<label>`; icon-only controls need `aria-label`.
6. Check by keyboard: Tab through the page — visible focus, logical order, no traps. Check colour contrast (≥4.5:1 body text) and that meaning is never colour-only.
7. Re-audit to zero structural failures, then do one screen-reader or keyboard pass and report what the script cannot see.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `h1`, `heading-order`, `image-alt`, `lang`, `title`, `viewport`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Contrast ratios, focus visibility/order, ARIA correctness, form labels, captions/transcripts for media, touch target size, reduced-motion respect.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Headings jump H1 → H3 → H2 for styling, and five links all say 'Read more'.
- **Why:** Screen-reader users navigating by headings/links hear nonsense, and crawlers get a broken topic outline.
- **Solution:**
  ```html
  <h2>Wallet prices</h2>
  <a href="/products/wallet">See leather wallet prices and sizes</a>
  ```
- **Steps:**
  1. Re-level headings to match the real outline; restyle with CSS classes.
  2. Rename generic links to describe their destination.
  3. Re-audit (`heading-order` passes) and Tab through the page checking focus.
- **Verify:** Audit structure checks pass; keyboard-only navigation reaches every action with visible focus.

## Safety
Accessibility is for people first — never add ARIA or alt text purely as keyword decoration. It supports SEO; it is not a ranking trick or guarantee.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
