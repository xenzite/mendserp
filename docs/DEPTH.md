# Depth + Distribution (v1.3)

Migration safety, accessibility/security/local/e-commerce depth, the 404
monitor, AI prompt spot-checks, `llms.txt`, community plugins, client
reports, i18n summaries, and Tier-D BYOK interfaces. Original
implementation, zero dependencies. Every report opens with the visual
percent summary, then **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**
with a proof trace, in Markdown/HTML/JSON/CSV.

```bash
node scripts/audit.mjs ./dist --base https://example.com --depth
node scripts/audit.mjs ./dist --client-report client.html --lang es
```

`--depth` appends accessibility + local/e-commerce + `llms.txt`
validation (+ header-config inspection) for a local folder, or live
security headers for a URL. The audit score is unchanged — depth is
evidence, not a new grade.

## #18 Site migration — old vs new URLs

```bash
node scripts/intel.mjs migration old-urls.txt new-urls.txt \
  --redirects map.csv --map-out redirects.csv
node scripts/intel.mjs migration old-sitemap.xml new-crawl.json \
  --redirects map.csv --verify --base https://new-domain.example.com
```

Inputs can be one-per-line text, CSV (`url` column), `sitemap.xml`, or
Mendserp crawl/audit JSON — whatever the migration actually has. The
report classifies every old URL as **kept** (same path), **moved**
(redirect to a live page), or **lost**, and flags duplicate rules,
redirect chains/loops inside the map, and redirects pointing at pages
that do not exist on the new site. Lost URLs get the **closest live
page as a labelled suggestion with a confidence score**; below the
confidence floor the verdict is `MANUAL — choose` because Mendserp
never guesses a redirect target. `--map-out` writes the redirect map
(CSV, or `--map-format netlify|apache|nginx|next|wordpress`).
`--verify --base` actually fetches old URLs on the new host
(SSRF-guarded, capped, rate-limited) and reports live chains and
temporary 302/307 redirects that should be 301/308.

## #21 404 / redirect monitor

```bash
node scripts/intel.mjs not-found access.log --known-urls sitemap.xml --map-out redirects.csv
node scripts/intel.mjs not-found broken.csv --known-urls live-urls.txt --redirects map.csv
```

Broken URLs come from a server log (404/410 grouped by hits with top
referrer), a CSV (`url,hits`), or crawl JSON. Each gets a verdict:
stale (live now), already redirected, suggested redirect to the
closest live page, or `MANUAL`. Sorted by hits so the painful ones
come first; `--map-out` writes the redirect map for review.

## #19 Accessibility + security headers

```bash
node scripts/intel.mjs a11y ./dist
node scripts/intel.mjs security https://example.com
node scripts/intel.mjs security headers.txt --target https://example.com
node scripts/intel.mjs security ./dist        # inspects _headers / vercel.json / .htaccess
```

Accessibility reads **served HTML only**: missing `lang`, zoom
blocking, images without `alt` (`alt=""` decorative is allowed),
unlabelled form controls (placeholder is not a label), nameless or
generic links/buttons, heading skips/empties, positive `tabindex`,
duplicate ids, `aria-hidden` wrapping focusable elements, inline-style
contrast below WCAG AA 4.5:1, and missing skip links. It is **not a
WCAG certification** — rendered layout, JS widgets and external-CSS
contrast need manual/assistive-tech testing, and the report says so.

Security headers: HSTS strength, CSP presence/weakness
(`unsafe-inline`/`unsafe-eval`/`default-src *`), `nosniff`,
clickjacking protection, Referrer/Permissions/COOP policies,
version-disclosure banners, and cookie flags — each with the exact
header snippet to add. Response headers only; not a penetration test.

## #20 Local / e-commerce depth

```bash
node scripts/intel.mjs local ./dist
node scripts/intel.mjs ecommerce ./dist
```

Local: `LocalBusiness` completeness (name/address/telephone/hours/
geo/url/sameAs), **NAP consistency** — schema phone vs visible phones
vs `tel:` links, name/address variants across pages — and a
Maps/Business-Profile link check. Skeletons use `MANUAL` placeholders;
Mendserp never invents your address or phone, and it cannot create or
verify a Google Business Profile.

E-commerce: `Product` completeness (brand, sku/mpn/gtin, image,
offers), availability enumeration validity, **stock/price mismatch**
between schema and the visible page, ratings without counts,
breadcrumbs, **faceted-navigation** URL patterns with a
canonical/robots/noindex strategy, self-canonical facets, and
**pagination canonicalised to page 1** (which hides deep products).

## #24 AI prompt spot-check (BYOK, sample)

```bash
node scripts/intel.mjs prompts --brand "Your Brand" --domain example.com
OPENAI_API_KEY=your-key node scripts/intel.mjs prompts \
  --brand "Your Brand" --domain example.com --provider openai --live
```

Providers: `openai` (`OPENAI_API_KEY`), `anthropic`
(`ANTHROPIC_API_KEY`), `perplexity` (`PERPLEXITY_API_KEY`), `gemini`
(`GEMINI_API_KEY`). **Dry-run is the default** and prints the exact
planned requests with secrets shown as env names only. `--live` needs
your own key in the environment; keys are sent in headers (never
URLs), never stored, never printed, and tests mock the provider — no
real keys in tests. Custom prompts: repeat `--prompt "…"` or
`--prompts prompts.txt` (capped at 20). The result is labelled
**SAMPLE**: a handful of prompts on one day shows whether the brand is
mentioned and the domain cited; it is not visibility tracking and not
a ranking.

## #25 llms.txt generate + validate

```bash
node scripts/intel.mjs llms ./dist --base https://example.com          # validate existing, or preview generated
node scripts/intel.mjs llms ./dist --base https://example.com --write  # create (never overwrites)
node scripts/intel.mjs llms-validate llms.txt --known-urls sitemap.xml
```

Generation uses only facts already on your pages (titles,
descriptions, URLs, inlink ranking; legal pages go under `## Optional`).
Validation checks the H1, blockquote summary, `##` sections, absolute
links, duplicates, dead links vs a known URL list, link count, and
missing notes. Honest limit, stated in every report: `llms.txt` is a
discovery aid some AI tools read; it is **not a ranking factor** and
Google has said it does not use it. Keep it accurate or do not ship it.

## #29 Community plugins

See [PLUGINS.md](PLUGINS.md). Short version: local `.mjs` files named
in `mendserp.config.json` (`"plugins": ["./my-checks.mjs"]`), run via
`intel plugins <dir>` and automatically during `audit` of a local
folder. Remote/package plugins are refused.

## #30 Team / client report

```bash
node scripts/audit.mjs ./dist --base https://example.com \
  --client-report client.html --client "Acme Ltd" --logo https://acme.example.com/logo.png
node scripts/intel.mjs client-report audit.json --client "Acme Ltd" --html client.html
```

Print/PDF-ready HTML (A4 `@page` rules, page-break-safe job cards):
cover with logo slot (placeholder with setup hint when no logo is
configured), executive summary, readiness bars, and a
**job-numbered fix list** (`JOB-001`…) ordered by severity with
owner/done/date fields a team can work through. Branding can live in
config: `"report": { "client": "…", "logo": "…", "preparedBy": "…",
"footer": "…" }`. Print from the browser → Save as PDF; Mendserp
ships no PDF engine and needs none.

## #31 i18n report summaries

```bash
node scripts/audit.mjs ./dist --lang es
node scripts/intel.mjs migration old.txt new.txt --lang hi
```

English is the source language and the full report stays English. A
locale appends a localized **core summary** (score/health + fix-first
list with translated check names): `bn` (since v0.5), plus `es`,
`hi`, `pt`, `fr`, `de` in v1.3. Untranslated check ids fall back to
the English id. Community locales: copy one entry in
`scripts/lib/i18n.mjs`, translate `strings` and `checks`, keep check
ids identical, open a PR.

## #32–35 Tier-D BYOK interfaces

```bash
node scripts/intel.mjs byok commoncrawl example.com
node scripts/intel.mjs byok openpagerank example.com --live
node scripts/intel.mjs byok dataforseo example.com --keyword "seo tools"
node scripts/intel.mjs byok rank example.com --keyword "seo tools"
```

Interfaces, not data. **Dry-run by default** — the plan shows the exact
request, cost note, and limits before anything is sent.

| Provider | Key (env) | What live returns | Honest limit |
| --- | --- | --- | --- |
| Common Crawl | none (public index) | captures in the latest index | crawl presence, not backlinks/authority |
| OpenPageRank | `MENDSERP_OPENPAGERANK_KEY` | their 0–10 domain score + global rank | not Google PageRank (retired 2016), not a ranking guarantee |
| DataForSEO | `MENDSERP_DATAFORSEO_LOGIN` + `MENDSERP_DATAFORSEO_PASSWORD` | live SERP snapshot per keyword | **paid per request**; one snapshot is not rank tracking |
| Rank tracking | `MENDSERP_RANK_API_KEY` + `MENDSERP_RANK_API_URL` (https) | your provider's `{results:[{keyword,position,url}]}` | interface only — Mendserp ships no rank database |

Unconfigured means "not fetched", never a made-up number. Live results
are labelled with source and fetch time; missing fields stay `null`.
