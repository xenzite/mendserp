---
name: seo-ecommerce
description: "Product and category page SEO: Product schema, price/availability honesty, faceted navigation, out-of-stock handling. Use for online shops and product pages."
---
# E-commerce SEO

## When to use
A shop's product/category pages get little search traffic, or rich results (price, availability) are missing/wrong.

**Ask for first:** Shop URL or build folder, 2–3 best-selling product URLs, and how prices/stock are updated (manually, feed, platform).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Ranklume repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <product-url>
   node scripts/audit.mjs <dir> --base <site-url>   # whole catalogue build
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit one product page, one category page and the homepage separately — each template fails differently; then audit the folder to see how widespread each failure is.
4. Product pages: unique title with product + key spec, description that is not only the manufacturer's text, `image-alt`, Product JSON-LD whose price/currency/availability match the visible page exactly.
5. Category pages: a short unique intro, internal links to subcategories and best sellers, canonical on filtered/sorted variants pointing to the clean category URL so filters do not create thousands of duplicates.
6. Out of stock: keep the page live with alternatives and a restock note (it may hold links and rankings); redirect only when the product is permanently replaced by a close equivalent.
7. Fix templates, not single products, where the platform allows; re-audit a sample of each template after deploy.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `title`, `meta-description`, `canonical`, `canonical-match`, `image-alt`, `image-dimensions`, `schema`, `schema-types`, `internal-links`, `duplicate-titles`, `duplicate-descriptions`, `indexable`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Price/stock accuracy in schema vs page, faceted-navigation indexation, pagination, product feed quality (Merchant Center), review authenticity, checkout crawl waste.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Every product page has the same meta description and Product schema with a price lower than the page shows.
- **Why:** Duplicates give search engines nothing to choose between, and a schema price that disagrees with the page can lose rich results and trust.
- **Solution:**
  ```json
  {"@context":"https://schema.org","@type":"Product","name":"Leather Wallet","offers":{"@type":"Offer","priceCurrency":"BDT","price":"850","availability":"https://schema.org/InStock"}}
  ```
- **Steps:**
  1. Generate the description from real attributes (material, size, delivery) in the product template.
  2. Feed schema price/availability from the same data source as the visible price — never type it twice.
  3. Re-audit three products and compare schema values against the page by eye.
- **Verify:** Duplicate-description check passes site-wide; schema validates and matches the page price on every sampled product.

## Safety
Never put a price, discount, stock state, rating, or review count in schema that is not true on the page. Rich results are earned, never guaranteed.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
