# How Mendserp scores your site

Mendserp's score is a **deterministic checklist result**: the same HTML always
produces the same score, in both the Node and Python editions. It is not a
ranking guarantee, and it never will be — no tool can promise a position on
Google, Bing, Yandex, Baidu or in AI answers.

This page publishes every weight and the reasoning behind it, so you can
disagree with us in the open. If a weight looks wrong, open an issue.

## The rules

1. Each check has a **weight**. A page's score is
   `passed weight ÷ total weight × 100`, rounded.
2. **Critical failures cap the score at 49**, whatever else passes. Two
   checks are critical because they can hide a page from search entirely:
   - `indexable` — a `noindex` tag tells search engines to drop the page.
   - `robots-crawlers` — `robots.txt` fully blocks a major search crawler
     (Googlebot, Bingbot, YandexBot, Baiduspider, DuckDuckBot, or `*`).
   Critical failures also appear as a 🔴 **Critical warnings** section at the
   top of every report, with evidence.
3. Every check carries a **severity** (`critical` / `high` / `medium` /
   `low`, derived from the table below) and **evidence**: the exact page and
   what was observed there, so every finding can be verified by hand.
4. A site score is `85%` average page score + `15%` site-wide checks
   (duplicate titles/descriptions, broken internal links, reciprocal
   hreflang; in `--crawl` mode also the crawl checks below). A critical
   failure on any page caps the site score at 49 too. Crawl health (the
   percent bar in crawl reports) is the share of crawled URLs with no crawl
   issue, minus 5 points per critical issue — a checklist view, not a
   ranking claim.
5. Readiness percentages (Technical / Content / Authority / AI-search, and
   per-engine) reuse the same weights inside each group — they are views of
   the same checklist, not separate opinions.

## Weights and why

| Check | Weight | Why this weight |
|---|---:|---|
| `indexable` (no noindex) | 10, **critical** | noindex removes the page from search; nothing else matters if it fails. |
| `robots-crawlers` | 8, **critical** | A blocked crawler cannot index you at all on that engine. |
| `title` | 8 | The headline search engines and AI assistants show. |
| `meta-description` | 8 | Your free ad copy in search results; earns the click. |
| `canonical` | 7 | Stops duplicate URLs splitting your ranking signals. |
| `broken-internal-links` | 7 | Wastes crawl budget and frustrates visitors. |
| `canonical-match` | 6 | A canonical pointing elsewhere can index the wrong page. |
| `h1` | 6 | One clear heading states what the page is about. |
| `schema` | 6 | Valid structured data helps engines and AI cite you correctly. |
| `sitemap` | 6 | Helps engines discover every page, especially deep ones. |
| `https` | 6 | Ranking and trust signal; browsers warn on plain HTTP. |
| `js-rendering` | 6 | If content only appears after JavaScript runs, crawlers that read served HTML see an empty page. Server-rendered pages pass. |
| `duplicate-titles` (site) | 6 | Identical titles make your own pages compete. |
| `viewport` | 5 | Without it the page renders tiny on phones. |
| `open-graph` | 5 | Controls how shared links look everywhere. |
| `image-alt` | 5 | Image search + accessibility. |
| `word-count` | 5 | Thin pages rarely satisfy search intent. |
| `hreflang-reciprocal` (site) | 5 | One-way hreflang annotations are ignored; x-default is the fallback. |
| `robots-txt` | 4 | Crawl rules + sitemap pointer. |
| `internal-links` | 4 | Spreads authority, helps discovery. |
| `render-blocking` | 4 | Head scripts without async/defer hurt Core Web Vitals. |
| `hreflang` | 4 | Valid codes, absolute URLs, self-reference. |
| `duplicate-descriptions` (site) | 4 | Wasted ad copy on every page but one. |
| `title-length` | 3 | Too short says too little; too long gets cut off. |
| `meta-description-length` | 3 | Outside 50–160 chars it is truncated or ignored. |
| `heading-order` | 3 | Structure for screen readers and AI parsing. |
| `schema-types` | 3 | Specific @types unlock rich results. |
| `page-weight` | 3 | Heavy HTML slows first paint on mobile networks. |
| `lang` | 2 | Language signal for engines, readers, translators. |
| `image-dimensions` | 2 | Prevents layout shift while images load. |
| `twitter-card` | 1 | Rich preview on one platform. |
| `favicon` | 1 | Recognisable in tabs and results. |
| `favicon-sizes` | 1 | Crisp icon everywhere. |
| `external-links` | 1 | Citing credible sources supports E-E-A-T. |
| `crawl-status` (crawl) | 8 | Crawled URLs returning 4xx/5xx or timing out cannot be indexed. |
| `crawl-indexability` (crawl) | 8 | Sitemap/linked URLs blocked by robots or noindex (meta or X-Robots-Tag) send contradictory signals. |
| `crawl-redirects` (crawl) | 6 | Chains >1 hop and loops lose signals and visitors. |
| `crawl-canonical-chain` (crawl) | 6 | Canonical chains/loops/bad targets are usually ignored. |
| `sitemap-deep` (crawl) | 6 | Duplicate/cross-host/invalid sitemap entries waste crawl budget. |
| `robots-deep` (crawl) | 5 | Malformed robots rules are ignored or over-block. |
| `crawl-orphans` (crawl) | 4 | Orphan/deep pages get little authority and late discovery. |
| `schema-deep` (crawl) | 4 | Missing required fields = no rich-result eligibility. |
| `crawl-compression` (crawl) | 3 | Uncompressed HTML slows first paint on mobile networks. |
| `llms-txt` | 1 | A proposed convention some AI tools read. **Google has said it does not use llms.txt**, so it carries the lowest weight: cheap to add, never a substitute for crawlable content. Earlier versions weighted it 5 — that was wrong, and v0.8 fixes it. |

## Honest limits

- Mendserp reads the **served HTML**. The `js-rendering` check warns when a
  page looks like an empty JavaScript shell (near-zero words + an empty
  `#root`/`#__next`-style container + script bundles), with framework-specific
  fixes for Next.js, Nuxt, Astro, Angular and Vite SPAs — By default it does not
  execute JavaScript. Add `--render` to also render the page in your system
  Chrome/Chromium and diff served vs rendered (words, title, meta, H1,
  canonical, social tags) — the score itself still grades the served HTML,
  because that is what raw-HTML crawlers see.
- Scores compare **checklist completeness**, not content quality, backlinks,
  or real rankings. A 100 means "nothing on this list is broken", not
  "you will rank first".
- Weights are judgement calls, published here so they can be challenged.
  Changes are recorded in the [CHANGELOG](../CHANGELOG.md).
