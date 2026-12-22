---
name: seo-ai-citation
description: "Get cited by AI answers honestly: llms.txt, crawler access choices, extractable facts, entity clarity. Use for ChatGPT/Perplexity/Gemini/Copilot visibility."
---
# AI citation readiness

## When to use
The user wants their site cited in AI answers, or asks whether to block GPTBot/PerplexityBot/CCBot.

**Ask for first:** Site URL/folder, the facts the business wants quoted (services, area, prices), and the owner's stance on AI training vs AI search crawlers.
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
3. Audit and read the AI-search bar: `llms-txt`, `schema`, `schema-types`, plus `robots-crawlers` showing which AI crawlers are currently blocked.
4. If llms.txt is missing, preview `node scripts/fix.mjs <dir> --base <site-url>` to generate a starter, then edit it into a truthful map: one-line summary, key pages with one-line descriptions, contact facts. Keep it short and current; stale prices in llms.txt will be quoted back.
5. Make facts extractable on the pages themselves: clear H2 questions, direct first-sentence answers, tables for prices/specs, named entities (business, place, people) consistent with schema. AI systems cite pages they can parse and trust.
6. Explain the crawler choice plainly: allowing search/answer crawlers (e.g. OAI-SearchBot, PerplexityBot) aids citation; training crawlers (e.g. GPTBot, CCBot, Google-Extended) are a separate owner decision. Record the decision in robots.txt deliberately, never by accident.
7. Test: ask two AI assistants the target questions, note whether/how the site is cited, fix factual errors at the source page. Re-audit.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `llms-txt`, `schema`, `schema-types`, `robots-crawlers`, `heading-order`, `word-count`, `external-links`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Entity consistency across web profiles, citation presence in AI answers, fact accuracy when quoted, brand mention volume, original data/research worth citing.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** robots.txt blocks every AI crawler by a copied template, and the pricing page hides prices inside an image.
- **Why:** AI answer engines cannot fetch or read the facts, so competitors get cited for the user's own services.
- **Solution:**
  ```text
  # llms.txt
  # Rifat Store
  > Leather goods shop in Dhamrai. Cash on delivery across Bangladesh.
  ## Pages
  - [Wallet prices](https://example.com/products/wallet): sizes and prices
  ```
- **Steps:**
  1. Allow the answer/search crawlers the owner approves; keep training-crawler choice explicit.
  2. Put prices/specs as real text and tables on the page, mirrored in schema.
  3. Publish llms.txt, re-audit (AI-search bar), then test citations in two assistants.
- **Verify:** `llms-txt` and schema checks pass; assistants can fetch the pages and quote facts that match the site.

## Safety
Never stuff llms.txt or pages with instructions aimed at manipulating AI answers, fake facts, or hidden text. Citation is earned and never guaranteed.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
