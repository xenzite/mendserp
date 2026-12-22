---
name: seo-news
description: "News/publisher readiness: Article schema, author and date honesty, sitemap freshness, headline clarity. Use for blogs, magazines and news-style publishing."
---
# News and fresh-content SEO

## When to use
A publication wants articles in Top Stories/Google News, or fresh posts are indexed slowly or with wrong dates/authors.

**Ask for first:** Publication URL, how articles are published (CMS), and whether author pages exist. Confirm who the real authors are.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <article-url>
   node scripts/audit.mjs <site-url> --crawl
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit a recent article and the homepage: article pages need unique title/H1, meta description, canonical, and Article/NewsArticle schema with true author and dates.
4. Dates must be honest: `datePublished` when first published, `dateModified` only on real updates. Never bump dates to look fresh — it is visible and penalised.
5. Author trust: named author with a bio page, contact/about pages, corrections policy for news. Anonymous, dateless articles struggle to earn news placement.
6. Freshness plumbing: new articles appear in the sitemap automatically with correct lastmod, are linked from the homepage/section pages within minutes, and are not blocked by robots/noindex leftovers.
7. Headlines: clear and specific beats clever; keep the key phrase early, avoid ALL CAPS and clickbait the article does not pay off. Re-audit a fresh article after each template change.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `title`, `meta-description`, `canonical`, `schema`, `schema-types`, `sitemap`, `indexable`, `internal-links`, `word-count`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** NewsArticle fields (author, dates, image), publisher logo, sitemap update speed, author-page quality, originality vs wire copy, correction transparency.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** Articles show 'Admin' as author, no publish date on the page, but schema claims today's date on a year-old post.
- **Why:** Readers and news systems cannot judge who wrote it or how fresh it is, and the false date damages trust when noticed.
- **Solution:**
  ```json
  {"@context":"https://schema.org","@type":"NewsArticle","headline":"…","author":{"@type":"Person","name":"Real Author Name"},"datePublished":"2026-12-20","dateModified":"2026-12-21"}
  ```
- **Steps:**
  1. Show the real author and publish date on the page; link the author bio.
  2. Feed schema dates from the CMS publish/update fields — never type them by hand.
  3. Re-audit a new article within an hour of publishing to confirm sitemap + schema.
- **Verify:** Article passes schema/title/canonical checks with truthful dates; new posts appear in the sitemap without manual steps.

## Safety
Never invent authors, dates, quotes, or news events, and never copy other outlets' reporting. News placement is editorial and algorithmic — never guaranteed.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
