# Graph + Fix intelligence (v1.0)

Mendserp 1.0 adds a second layer beside the core audit: it maps how your
pages link to each other, reads your content and images in depth,
compares you with a competitor crawl, turns Search Console / Bing CSV
exports into a priority list, and writes framework-aware fix plans.
Everything is local, dependency-free, and original — no API keys.

Every report opens with a **visual percent summary**, then each issue as
**Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**, with proof (page →
observed value → exact change → verify) in Markdown, HTML, JSON and CSV.
Health percentages are checklist numbers, never ranking guarantees.

## One command for everything

```bash
node scripts/intel.mjs all ./my-site --base https://example.com \
  --map link-map.html --html report.html --csv report.csv
# or inside the normal audit (score unchanged, intelligence appended):
node scripts/audit.mjs ./my-site --base https://example.com --intel --map link-map.html
```

## Internal-link graph + visual map (#3)

```bash
node scripts/intel.mjs graph ./my-site --base https://example.com --map link-map.html
```

Per page: inlinks/outlinks, click depth from home, orphan/unreachable
flags, and an **iterative link score** (PageRank-style, damping 0.85,
strongest page = 100) so you can see which pages your own site treats as
important. Anchor quality is scored (empty/generic "click here"/raw URL/
single-word/descriptive), plus same-anchor-to-many-targets and
over-optimized repeated exact anchors. `--map` writes a standalone HTML
visual map: columns are depth, circle size is link score, red is orphan
or unreachable.

## Framework-aware fix plans (#5)

```bash
node scripts/intel.mjs fix-plan ./my-site --base https://example.com            # dry-run diff
node scripts/intel.mjs fix-plan ./my-site --base https://example.com --write    # create mendserp-fixes/
node scripts/fix.mjs   ./my-site --base https://example.com --framework next    # same plan inside fix
node scripts/fix.mjs   ./my-site --base https://example.com --redirects pairs.csv --write
```

Framework is auto-detected (config files, `package.json`, built-HTML
markers) or forced with `--framework next|astro|wordpress|shopify|hugo|static`:

| Framework | Generated plan |
|---|---|
| Next.js | `next-metadata.ts` — App Router `Metadata` per route (title, description, canonical, Open Graph) from your existing copy + apply README |
| Astro | `astro-seo.ts` — per-page title/description/canonical props for your layout |
| WordPress | `wordpress-yoast-rankmath.csv` — URL, SEO title, meta description, focus keyphrase (MANUAL), canonical + field map for Yoast (`_yoast_wpseo_*`) and Rank Math (`rank_math_*`) |
| Shopify | `shopify-seo.liquid` — theme head snippet using native `page_title`/`page_description`/`canonical_url` |
| Hugo | `hugo-front-matter.toml` — title/description front matter per page |
| Static | Points at `fix.mjs`, which applies head fixes directly |

Also in every plan: **redirect maps** (Netlify `_redirects`, Apache,
Nginx, Next `redirects()`, WordPress Redirection CSV) from a
`from,to,status` CSV you supply; **internal-link suggestions** for
orphan/deep/weak pages (source pages ranked by topic overlap, anchor =
the target's own title/H1); and a **schema skeleton**
(`suggested-schema.json`: WebPage/Article + WebSite + BreadcrumbList)
generated only from facts already on the page and validated against the
required fields for its types — missing facts stay MANUAL.

Safety contract, unchanged: dry-run diff first, `--write` only creates
new files under `mendserp-fixes/`, never overwrites, never auto-merges
into your app, never invents descriptions, keyphrases, ratings or alt
text. `fix.mjs` also now adds image `width`/`height` measured from your
local image files (PNG/JPEG/GIF/WebP/SVG headers).

## Content intelligence (#13)

```bash
node scripts/intel.mjs content ./my-site
```

- **Near-duplicates:** 5-word shingle Jaccard similarity between every
  pair of pages (≥35% flagged, ≥70% high).
- **Cannibalization:** title/H1/H2 topic overlap ≥50% while bodies
  differ — two pages chasing one query.
- **Thin content:** under 300 words.
- **Readability:** Flesch reading ease + grade level (English heuristic).
- **Direct answer:** first-paragraph length, definition phrasing,
  question headings — how liftable your opening answer is for search
  snippets and AI answers.
- **Entities:** recurring capitalized phrases (a transparent proxy, not
  NER), listed per page.
- **E-E-A-T signals:** author, date, about/contact link, external
  citations, schema — scored, with missing signals named. Add only true
  signals.

## Image depth (#14)

```bash
node scripts/intel.mjs images ./my-site
```

Per image: format (WebP/AVIF vs legacy), local file size, intrinsic
dimensions from the file header, declared width/height, `loading=lazy`,
`srcset`/`sizes`, alt text, oversized detection (bytes > 200 KB,
intrinsic ≫ displayed, or > 2400px wide), and LCP checks — the first
image must not be lazy-loaded and should carry `fetchpriority="high"`
and/or a preload. `<picture>` WebP/AVIF sources count as modern.

## Competitor compare (#15)

```bash
node scripts/audit.mjs https://you.example --crawl --json > you.json
node scripts/audit.mjs https://rival.example --crawl --json > rival.json
node scripts/intel.mjs compare you.json rival.json --label-a You --label-b Rival
```

Head-to-head score/pages/readiness/crawl metrics, per-check pass rates,
your biggest gaps (checks they pass everywhere and you fail), your wins,
and schema types they use that you do not. Folder-audit and `--ci` JSON
work too; anything a report did not measure shows as `—`, never guessed.
Only crawl sites you may crawl — robots and rate limits still apply.

## Search Console / Bing CSV (#16)

```bash
node scripts/intel.mjs search queries.csv                  # GSC Queries/Pages or Bing Keywords export
node scripts/intel.mjs search queries.csv --previous last-month.csv
```

- **Priority list:** impressions × winnability × CTR headroom.
- **Striking distance:** positions 4–20, the pages closest to page 1.
- **CTR gap:** actual CTR vs a typical curve for the position
  (labelled estimate) with clicks-at-stake.
- **Decay:** with `--previous`, queries/pages whose clicks fell ≥25%;
  date-row exports are split in half automatically.

## Report formats

All `intel` commands accept `--json`, `--out report.md`,
`--html report.html`, `--csv report.csv` (one row per issue with proof
columns). `audit --intel` appends the same sections to the audit's
Markdown/HTML/CSV and adds an `intel` field to `--json`.
