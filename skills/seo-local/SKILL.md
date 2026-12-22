---
name: seo-local
description: "Local search readiness: LocalBusiness schema, name/address/phone consistency, map and review signals. Use for shops, clinics, services and 'near me' visibility."
---
# Local SEO setup

## When to use
A physical business or service-area business wants customers from its city/area, or asks about Google Maps / 'near me' searches.

**Ask for first:** Exact business name, address (or service area), phone, opening hours, category, and the Google Business Profile link if one exists. Use only details the owner confirms.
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
   per-engine readiness) and lead with the AI-search bar, e.g.
   `AI-search ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the homepage and contact/location page; local pages often fail `schema`/`schema-types` and carry no machine-readable address.
4. Check NAP consistency by eye: name, address, phone must match character-for-character on the site, Google Business Profile, Facebook page and directories. List every mismatch you find.
5. Add LocalBusiness JSON-LD built only from owner-confirmed facts (see seo-schema for validation). Include `geo`, `openingHoursSpecification`, `telephone`, `address` only when true.
6. Make the contact path one tap on mobile: `tel:` link, directions link, hours visible without scrolling. Confirm with the `viewport` check plus a real phone-width look.
7. Hand the owner the off-site checklist: claim/verify Google Business Profile, pick the primary category, add real photos, ask happy customers for reviews (never buy or invent them), reply to reviews.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `schema`, `schema-types`, `title`, `meta-description`, `viewport`, `canonical`, `open-graph`, `indexable`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Google Business Profile completeness and category, review count/rating/recency, directory citations, map pin accuracy, photos, local backlinks (chamber, local press, suppliers).

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The site shows 'Rifat Store, Dhamrai' but the map listing says 'Rifat General Store' with a different phone number.
- **Why:** Search engines treat mismatched name/phone as possibly two businesses, splitting trust and reviews between them.
- **Solution:**
  ```json
  {"@context":"https://schema.org","@type":"Store","name":"Rifat Store","telephone":"+8801XXXXXXXXX","address":{"@type":"PostalAddress","addressLocality":"Dhamrai","addressCountry":"BD"}}
  ```
- **Steps:**
  1. Ask the owner which name and number are correct — do not guess.
  2. Update the site footer, contact page and schema to that exact name/number.
  3. Update the Google Business Profile and Facebook page to match, then re-audit.
- **Verify:** `schema-types` passes with the business type; search the business name + area and confirm one consistent listing appears.

## Safety
Never invent an address, hours, ratings, or reviews, and never create fake listings. Local visibility also depends on distance and reviews, which no code change can guarantee.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
