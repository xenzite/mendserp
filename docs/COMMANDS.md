# Mendserp commands

Everything runs locally. No API keys, no account, no dependencies.
Requirements: Node.js 20 or newer for the main edition, or Python 3 for the
Python edition (audit only). Run commands from the Mendserp folder unless a
path says otherwise. In Claude Code, replace `scripts/` with
`${CLAUDE_PLUGIN_ROOT}/scripts/`.

> A score is a checklist result, not a ranking guarantee. No command here can
> promise a position, traffic, indexing, or an AI citation.

## Audit — `scripts/audit.mjs`

```bash
node scripts/audit.mjs <url|file|dir> [options]
```

The target decides the mode:

| Target | What happens |
|---|---|
| `https://example.com/page` | Fetches that one page, plus `/robots.txt`, `/sitemap.xml`, `/llms.txt` from the same origin |
| `https://example.com --crawl` | Link-following BFS crawl: seeds from sitemaps (index recursion) + the start URL, follows internal links, records status/redirects/X-Robots-Tag/canonical chains/depth/orphans, deep-validates sitemap/robots/schema, scores the site |
| `./index.html` | Audits one local file |
| `./dist` (a folder) | Audits every `.html` page in the folder (first 100), with site-wide duplicate and broken-internal-link checks |

Options:

| Flag | Meaning |
|---|---|
| `--base https://example.com` | Production base URL. Enables canonical-match and HTTPS checks for local files/folders, and correct fix commands in the report |
| `--crawl` | Whole live site: BFS crawl from sitemap seed + internal links (URL targets only). `--max-pages` alone also implies `--crawl` |
| `--max-pages 100` | Crawl cap (default 100). The report says when the cap truncated the crawl |
| `--max-depth 5` | Deepest link depth to follow from the start URL (default 5; sitemap seeds start at depth 1) |
| `--concurrency 4` | Pages fetched at once within a crawl level (default 4; lower it for fragile hosting) |
| `--crawl-delay 100` | Minimum milliseconds between request starts to the same host (default 100). A robots.txt `Crawl-delay` asking for slower is honoured |
| `--timeout 10000` | Per-request timeout in milliseconds (default 10000) |
| `--max-bytes 2097152` | Response size cap in bytes (default 2 MiB); larger bodies are truncated and flagged |
| `--ignore-robots` | Crawl even where robots.txt disallows. Your own site only — default is to respect robots.txt and report blocked URLs without fetching them |
| `--allow-private` | Disable the SSRF address guard (localhost/private/metadata). **Only for your own local dev server** — never for a URL someone else gave you |
| `--json` | Machine-readable output for agents, scripts, and dated baselines |
| `--ci` | CI mode: print only clean, stable JSON (`schemaVersion: 1`, no parsed-HTML blob) to stdout; exit `1` when the gate fails (see below) |
| `--baseline baseline.json` | Compare against a saved baseline (from `--ci` or `--json`); any check that regressed pass → fail fails the gate |
| `--fail-under 80` | Fail the gate when the score is below this number (0–100) |
| `--out report.md` | Write the Markdown report to a file instead of printing it |
| `--html report.html` | Also write a standalone HTML report (visual bars included) |
| `--csv report.csv` | Also write a CSV of checks (spreadsheet/CI friendly) |
| `--lang bn\|es\|hi\|pt\|fr\|de` | Add a localized core summary section (score + fix-first list, check names translated; full report stays English). See [DEPTH.md](DEPTH.md#31-i18n-report-summaries) |
| `--depth` | v1.3: append accessibility + local/e-commerce + llms.txt validation (local folder) or live security headers (URL); score unchanged. See [DEPTH.md](DEPTH.md) |
| `--client-report client.html` | v1.3: also write a print/PDF-ready client report with logo slot + job-numbered fix list (`--client Name`, `--logo url`, `--prepared-by Name`; or config `report`) |
| `--render` | Optional: render the page in your system Chrome/Chromium (headless) and diff served HTML vs post-JavaScript DOM. Core audit stays raw HTML; nothing is downloaded |
| `--chrome /path/to/chrome` | Browser to use for `--render` (or set `MENDSERP_CHROME`). Without it, Mendserp looks on PATH and in standard install locations |
| `--render-timeout 30000` | Milliseconds to wait for rendering (default 30000) |
| `--intel` | v1.0 Graph+Fix intelligence for a local folder: link graph, content, images, framework fix plan appended to MD/HTML/CSV/JSON (score unchanged). See [GRAPH-FIX.md](GRAPH-FIX.md) |
| `--map link-map.html` | With `--intel`: also write the standalone visual link map |
| `--framework next` | With `--intel`: force the framework fix plan (next/astro/wordpress/shopify/hugo/static; default auto-detect) |
| `--config mendserp.config.json` | Project config path (default auto-discovers next to the target, or in the cwd for URL targets): ignore globs, suppressions with reasons, weight overrides, custom checks. See [CONFIG.md](CONFIG.md) |
| `--no-config` | Skip config discovery for this run |
| `--sarif report.sarif` | Also write a SARIF 2.1.0 report for GitHub code scanning (see [GITHUB-ACTION.md](GITHUB-ACTION.md)) |
| `--pr-comment comment.md` | Also write compact PR-comment Markdown (score bars, gate verdict, top fixes) |
| `--logs access.log` | v1.2: append server-log analysis + AI-bot analytics (local file only, never uploaded). `--sitemap sitemap.xml` / `--known crawl.json` for orphan/uncrawled, `--robots robots.txt` for AI-bot verdicts. See [LOGS-AI.md](LOGS-AI.md) |
| `--citability` | v1.2: append AI citability score per page (local folder) |
| `--cwv` | v1.2: append Core Web Vitals lab (your Chrome: LCP/CLS/TBT + assets). `--psi` adds PageSpeed Insights FIELD data with your `MENDSERP_PSI_KEY` (BYOK) |

Examples:

```bash
# One live page
node scripts/audit.mjs https://example.com/products/wallet

# Whole live site (BFS crawl: sitemap seed + internal links)
node scripts/audit.mjs https://example.com --crawl
node scripts/audit.mjs https://example.com --crawl --max-pages 500 --max-depth 4 --crawl-delay 200 --html crawl.html --csv crawl.csv
node scripts/audit.mjs http://127.0.0.1:8000 --crawl --allow-private   # your own dev server only

# Local build folder, with the real domain so canonicals can be checked
node scripts/audit.mjs ./dist --base https://example.com --out report.md --html report.html

# SPA site? Compare served HTML with what JavaScript renders (needs Chrome/Chromium installed)
node scripts/audit.mjs https://example.com --render

# Dated baseline for drift comparison (see the seo-drift skill)
node scripts/audit.mjs https://example.com --crawl --json > baseline-2026-12-22.json

# CI gate on deploys: clean JSON on stdout, non-zero exit on regressions
node scripts/audit.mjs ./dist --base https://example.com --ci > baseline.json   # once, commit it
node scripts/audit.mjs ./dist --base https://example.com --ci --baseline baseline.json --fail-under 80
# exit 0 = clean, exit 1 = regressed / below threshold (reasons on stderr,
# full regression list with before/after proof in the JSON `gate` field)
```

Every report starts with a **visual percent summary** (overall score,
Technical / Content / Authority / AI-search readiness, per-engine readiness),
then top fixes, then each failed check as **Problem → Why → Solution code →
Steps → Verify**, then your next 3 steps.

### Crawl mode and the SSRF guard

`--crawl` fetches `robots.txt` first and respects it (longest-match
Allow/Disallow, wildcards, `Crawl-delay`), seeds the queue from sitemaps
(robots.txt `Sitemap:` lines + `/sitemap.xml`, recursing into sitemap
indexes) and the start URL, then follows internal links breadth-first.
Canonical targets on the same host are fetched too, so canonical
chains/loops/bad targets are proven, not guessed. External links are
counted, never fetched. The crawl section (Markdown/HTML/JSON/CSV and the
clean `--ci` JSON under `crawl`) shows a **Crawl health** percent bar, a
per-URL evidence table (status, depth, inlinks, indexable, redirect hops,
`X-Robots-Tag`, compression) and every issue — HTTP errors, broken internal
links, redirect chains/loops, sitemap/noindex/robots contradictions,
canonical problems, orphans, deep pages, missing compression, deep
sitemap/robots/schema findings — as **Problem → Why → Solution → Steps →
Verify** with proof (page → observed → exact change). New site checks
(`crawl-status`, `crawl-redirects`, `crawl-indexability`,
`crawl-canonical-chain`, `crawl-orphans`, `crawl-compression`,
`sitemap-deep`, `robots-deep`, `schema-deep`) feed the site score; weights
are published in [SCORING.md](SCORING.md).

Every remote fetch (crawl and single-URL, Node and Python) goes through an
**SSRF guard**: http/https only, no embedded credentials, and localhost /
private / loopback / link-local / multicast / reserved / cloud-metadata
addresses are refused — including integer-encoded IPs, hostnames resolving
to private addresses, and every redirect hop (redirects are followed
manually with loop detection). Responses are time- and size-capped and
rate-limited per host. Honest limit: DNS is validated immediately before
each request, but the platform fetch re-resolves when connecting, so a
hostile DNS server flipping answers between lookups (rebinding/TOCTOU)
cannot be fully pinned with zero dependencies without breaking TLS.

Exit codes: `0` when the audit ran (even if the score is low — a low score is
a finding, not a crash), `2` when no target was given. A target that does not
exist or a crawl that cannot fetch any page fails with an error message.
With `--ci`, `--baseline`, or `--fail-under`, exit `1` means the CI gate
failed: a check regressed vs the baseline, the score is below
`--fail-under`, or — for plain `--ci` with neither — a critical check is
failing. `--ci` stdout is always parseable JSON; gate reasons go to stderr.

## Safe fix — `scripts/fix.mjs`

```bash
node scripts/fix.mjs <file|dir> [--base https://example.com] [--framework next|astro|wordpress|shopify|hugo|static] [--redirects pairs.csv] [--write]
```

**Dry-run by default.** Without `--write` it prints the plan and changes
nothing. Review the plan, then re-run with `--write` to apply.

What it can do, deterministically, from facts already on the page:

- Add missing head tags to **every page** in a folder (per-file dry-run
  diff shows exactly which lines land where): viewport, per-page canonical
  + `og:url` (needs `--base`), `og:title` / `og:description` copied from
  each page's own title/meta description, `og:type`, `twitter:card`,
  and `lang="en"` if `<html>` has no language (change it if your site is not
  English).
- Create `robots.txt`, `sitemap.xml` (needs `--base`; built from the
  folder's HTML pages), and a starter `llms.txt` — **only if they do not
  already exist**. Existing files are never overwritten.
- Write `suggested-schema.json`, a WebSite/Organization JSON-LD skeleton built
  from your existing site name and `--base` URL, for you to review and add
  yourself. Mendserp never injects schema into a page automatically.

- Add image `width`/`height` measured from your local image files
  (PNG/JPEG/GIF/WebP/SVG headers) where missing.
- With `--framework` (or `--redirects pairs.csv`): also plan suggested
  files under `mendserp-fixes/` — Next.js Metadata, Astro SEO props,
  WordPress Yoast/Rank Math field map, Shopify Liquid, Hugo front matter,
  redirect maps (Netlify/Apache/Nginx/Next/WordPress), internal-link
  suggestions, schema skeleton. Dry-run diff first; `--write` creates
  only new files, never overwrites, never auto-merges into your app.

What it refuses to invent (reported as `MANUAL`): meta descriptions,
`og:image`, image alt text, schema facts. Those need your real content —
follow the Problem → Solution steps in the audit report.

Notes: for a folder target, head-tag fixes apply to `index.html`; apply the
same tags to your templates so every page benefits. Work on a branch and read
the diff before deploying.

## Graph + Fix intelligence — `scripts/intel.mjs` (v1.0)

```bash
node scripts/intel.mjs all      ./dist --base https://example.com --map link-map.html
node scripts/intel.mjs graph    ./dist --base https://example.com --map link-map.html
node scripts/intel.mjs content  ./dist
node scripts/intel.mjs images   ./dist
node scripts/intel.mjs fix-plan ./dist --base https://example.com [--framework next] [--redirects pairs.csv] [--write]
node scripts/intel.mjs compare  you.json competitor.json [--label-a You] [--label-b Rival]
node scripts/intel.mjs search   queries.csv [--previous last-month.csv]
node scripts/intel.mjs keywords ./dist [--search gsc-queries.csv]  # v1.4 content+keyword suggestions
# every command: [--json] [--out report.md] [--html report.html] [--csv report.csv]
```

Link graph + visual map (in/out, depth, orphans, iterative link score,
anchor quality), content intelligence (near-duplicates, cannibalization,
thin, readability, direct answer, entities, E-E-A-T), image depth
(format/size/WebP-AVIF/lazy/srcset/LCP/oversized), competitor compare of
two crawls, Search Console/Bing CSV priorities (striking distance, CTR
gap, decay), and framework-aware fix plans. Visual percent summary first,
Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify with proof in MD/HTML/JSON/CSV.
Full guide: [GRAPH-FIX.md](GRAPH-FIX.md). `keywords` (v1.4) also runs inside
`all`, `audit --intel`, `audit --keywords [--search gsc.csv]` and MCP
`intel mode=keywords`: keyword suggestions with intent/priority/evidence,
a content plan, per-page primary keyword + problems + next action, and
cannibalization — mined from your own pages, **no invented search volume**
(demand only from your own Search Console/Bing export). Guide:
[KEYWORDS.md](KEYWORDS.md).

## Drift — `scripts/drift.mjs`

Compare a saved baseline audit with a newer one: what got fixed, what
regressed. This is how you prove a deploy did not break SEO.

```bash
node scripts/audit.mjs https://example.com --crawl --json > baseline.json
# ... deploy / wait a month ...
node scripts/audit.mjs https://example.com --crawl --json > current.json
node scripts/drift.mjs baseline.json current.json          # human report with per-page before/after proof
node scripts/drift.mjs baseline.json current.json --json   # machine output
```

Use the identical audit target and flags for both files, or the comparison
measures scope change, not drift. Exit code is `1` when anything regressed
(so CI can fail the build), `0` when clean, `2` on missing arguments. See
the `seo-drift` skill for triage order.

## IndexNow — `scripts/indexnow.mjs`

Tell Bing/Yandex-family engines that specific URLs changed, instead of
waiting for the next crawl. **Dry-run by default.**

```bash
node scripts/indexnow.mjs https://example.com/changed-page --key YOUR_KEY
node scripts/indexnow.mjs https://example.com/changed-page --key YOUR_KEY --write
```

- Needs your own IndexNow key, with the key file live at
  `https://<your-host>/<key>.txt` (see indexnow.org). The key can also come
  from the `INDEXNOW_KEY` environment variable; `--key-location` overrides
  the key-file URL. Never commit or share the key.
- Without `--write` it prints the payload it would POST (key hidden) and
  sends nothing. With `--write`, `200`/`202` means accepted.
- Ping only URLs that actually changed. Acceptance is not indexing, and
  indexing is not ranking.

## MCP server — `scripts/mcp.mjs` (v1.1)

```bash
node scripts/mcp.mjs   # or: npx mendserp mcp
```

Model Context Protocol over stdio (newline-delimited JSON-RPC 2.0) for any
MCP client — Claude Code, Codex, Cursor, VS Code, Windsurf, Gemini CLI.
Tools: `audit`, `fix-plan` (dry-run only, never writes), `drift`, `crawl`,
`intel`. Per-client setup: [MCP.md](MCP.md).

## GitHub Action, SARIF, PR comments (v1.1)

The composite action in `action.yml` audits on push/PR with a score/
baseline gate, an update-in-place PR comment, SARIF upload to code
scanning, and report artifacts. Copy `examples/github-action.yml` to get
started; full reference: [GITHUB-ACTION.md](GITHUB-ACTION.md). The same
outputs are available from the CLI with `--sarif` and `--pr-comment`.

## Project config — `mendserp.config.json` (v1.1)

Ignore globs, suppressions (written reason required, still shown in
reports), weight overrides, and simple custom checks
(require/forbid text, meta, schema type, word bounds). Full reference:
[CONFIG.md](CONFIG.md).

## Benchmark + proof suite — `scripts/benchmark.mjs`

```bash
node scripts/benchmark.mjs [--iterations 2000] [--json]  # throughput, pages/sec
node scripts/benchmark.mjs --proof [--runs 3] [--json]   # deterministic golden suite
```

`--proof` audits frozen golden fixtures (Next.js, Astro, WordPress, SPA
shell, ecommerce, local business) several times and proves score
stability, exact failed-check sets vs `test/golden/expected.json`, zero
false positives/negatives, and throughput. Exit `1` when the engine no
longer matches the golden expectations.

## Depth + Distribution (v1.3) — `scripts/intel.mjs`

Full guide: [DEPTH.md](DEPTH.md). Plugins: [PLUGINS.md](PLUGINS.md).
Proof/case study: [PROOF.md](PROOF.md). Demo recording: [DEMO.md](DEMO.md).
Marketplace pack: [MARKETPLACE.md](MARKETPLACE.md).

```bash
node scripts/intel.mjs migration old.txt new.txt [--redirects map.csv] [--verify --base https://new] [--map-out redirects.csv] [--map-format netlify|apache|nginx|next|wordpress|csv]
node scripts/intel.mjs not-found access.log|broken.csv|crawl.json --known-urls sitemap.xml [--redirects map.csv] [--map-out redirects.csv]
node scripts/intel.mjs a11y ./dist
node scripts/intel.mjs security https://example.com | headers.txt | ./dist
node scripts/intel.mjs local ./dist
node scripts/intel.mjs ecommerce ./dist
node scripts/intel.mjs llms ./dist [--base https://example.com] [--write] [--generate]
node scripts/intel.mjs llms-validate llms.txt [--known-urls sitemap.xml]
node scripts/intel.mjs prompts --brand "Your Brand" --domain example.com [--provider openai|anthropic|perplexity|gemini] [--model M] [--prompt "…"] [--prompts file.txt] [--live]
node scripts/intel.mjs plugins ./dist [--config mendserp.config.json]
node scripts/intel.mjs client-report audit.json [--client Name] [--logo url] [--prepared-by Name] [--html client.html] [--out summary.md]
node scripts/intel.mjs byok commoncrawl|openpagerank|dataforseo|rank example.com [--keyword "…"] [--live]
```

BYOK rules (`prompts`, `byok`, `--psi`): keys come from environment
variables only, are sent in headers (never URLs), never stored or
printed, and **dry-run is the default** — `--live` is explicit and
labelled SAMPLE/LIVE with source and time. Common intel flags:
`--json --out report.md --html report.html --csv report.csv
--lang bn|es|hi|pt|fr|de`.

## Python edition — `python/mendserp.py`

```bash
python3 python/mendserp.py <url|file|dir> [--json] [--base https://example.com] [--out report.md] [--allow-private]
python3 python/mendserp.py --version
```

Standard-library only. It runs the core audit checks and prints the same
style of report (visual summary, Problem → Solution steps), with the same
SSRF guard (`--allow-private` for your own dev server only) and deep
robots/sitemap/schema validation (`deepValidation` in `--json`, a Deep
validation section in the report). The Node edition is the full-featured
one (BFS crawl mode, HTML report, fix script, wider check set); use Python
where Node is unavailable.

## npm shortcuts

From the repo root (`package.json` scripts):

```bash
npm run audit -- ./dist --base https://example.com
npm run fix -- ./dist --base https://example.com        # dry-run
npm run intel -- all ./dist --base https://example.com  # Graph+Fix intelligence
npm test                                                 # node --test
npm run benchmark
npm run proof    # deterministic golden-fixture proof suite
npm run mcp      # MCP stdio server
```

## Skills (for AI coding agents)

Skills live in `skills/<name>/SKILL.md`. Each one tells an agent when to use
it, which commands to run, to show the visual percent summary first, and to
report every finding as Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify — with no
ranking guarantees. There are 31:

| Skill | Use it for |
|---|---|
| `seo-quick` | Fast audit of a URL, file, or folder |
| `seo-fix` | Apply deterministic fixes safely (dry-run first) |
| `seo-schema` | Schema.org JSON-LD: add or validate |
| `seo-geo` | AI-search readiness (llms.txt, crawler access) |
| `seo-rank` | Ranking plan across Google, Bing family, Yandex, Baidu, AI answers |
| `seo-technical` | Crawlability, indexability, canonicals, blockers |
| `seo-content` | Intent, titles, headings, depth, E-E-A-T signals |
| `seo-local` | LocalBusiness schema, NAP consistency, maps/reviews |
| `seo-ecommerce` | Product/category pages, price/stock schema honesty |
| `seo-images` | Alt text, dimensions, formats, lazy loading |
| `seo-sitemap` | sitemap.xml creation, hygiene, submission |
| `seo-hreflang` | Multilingual targeting, reciprocal hreflang |
| `seo-backlinks` | Honest link earning, toxic-link triage |
| `seo-competitor` | Side-by-side audit comparison and gap list |
| `seo-plan` | Prioritised 30-60-90 day action plan |
| `seo-keywords` | Keyword/intent mapping, cannibalisation fixes |
| `seo-performance` | Page weight, render-blocking, Core Web Vitals basics |
| `seo-mobile` | Viewport, tap targets, mobile-first parity |
| `seo-accessibility` | Headings, alt, link text, labels, contrast |
| `seo-security` | HTTPS, mixed content, headers, hacked-site triage |
| `seo-analytics` | Search Console/Bing setup, honest measurement |
| `seo-video` | VideoObject schema, transcripts, watch pages |
| `seo-news` | Article schema, author/date honesty, freshness |
| `seo-voice` | Spoken-answer structure, FAQ, local voice queries |
| `seo-programmatic` | Template pages at scale without thin content |
| `seo-internal-links` | Hubs, orphans, anchors, broken-link repair |
| `seo-duplicate` | Duplicate titles/descriptions/pages, variants |
| `seo-redirects` | 301 maps, chains, migration safety |
| `seo-social-meta` | Open Graph / Twitter card share previews |
| `seo-ai-citation` | Being cited by AI answers, crawler choices |
| `seo-drift` | Dated baselines and regression diffing after deploys |

Install routes per agent (Claude Code, Codex, Cursor, Gemini CLI, Copilot,
Windsurf, plain CLI) are in [INSTALL.md](INSTALL.md). The ranking playbook
the skills point to is [RANKING-PLAYBOOK.md](RANKING-PLAYBOOK.md).

## Suite (v1.5) — 100 functions

See `docs/SUITE.md` and `docs/100-FUNCTIONS.md`. Commands: `functions`, `suite`, `templates`, `topical-map`, `clusters`, `brief`, `content-gap`, `generate`, `roadmap`, `backlinks`, `ranks`, `citations`, `analytics`, `reviews`, `feed`, `history`, `dashboard`, `prompt-library`, `robots-test`.

## Phase A+B (v2.1–v2.2)

`mendserp compare <you> <rival>`, `mendserp serve`, `--pdf`, `--csv`,
`--security-consent` — see [PHASE-A.md](PHASE-A.md).
Phase B checks run inside the auto audit; local tools:
`mendserp phase-b vault-save|vault-list|snapshot|diff|share-card|watch|tasks|portal|monthly`
— see [PHASE-B.md](PHASE-B.md).
