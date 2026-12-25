<div align="center">

<img src="assets/logo.svg" alt="Mendserp logo" width="140" height="140"/>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:1e023f,50:32016e,100:3d0185&height=220&section=header&text=MENDSERP&fontSize=72&fontColor=f5f4fc&fontAlignY=38&desc=SEO%20audit%20that%20fixes%20itself&descSize=20&descColor=ddd7f9&descAlignY=58&animation=fadeIn" alt="Mendserp — SEO audit that fixes itself" width="100%"/>

<a href="https://github.com/xenzite/mendserp"><picture><source media="(prefers-color-scheme: dark)" srcset="https://readme-typing-svg.demolab.com?font=Poppins&weight=700&size=24&duration=2600&pause=900&color=DDD7F9&center=true&vCenter=true&width=720&lines=Audit.+Fix.+Verify.;Inside+any+AI+coding+agent;Every+search+engine.+AI+answers+too.;Zero+setup.+Zero+API+keys."><img src="https://readme-typing-svg.demolab.com?font=Poppins&weight=700&size=24&duration=2600&pause=900&color=3D0185&center=true&vCenter=true&width=720&lines=Audit.+Fix.+Verify.;Inside+any+AI+coding+agent;Every+search+engine.+AI+answers+too.;Zero+setup.+Zero+API+keys." alt="Audit. Fix. Verify. — inside any AI coding agent"/></picture></a>

# Mendserp — SEO Audit Plugin for AI Coding Agents That Auto-Fixes Your Site


**SEO audit that fixes itself — inside any AI coding agent.**

<p>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3d0185?style=for-the-badge&labelColor=1e023f" alt="License: MIT"/></a>
<a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-%3E%3D20-3d0185?style=for-the-badge&labelColor=1e023f&logo=node.js&logoColor=ddd7f9" alt="Node >= 20"/></a>
<a href="python/README.md"><img src="https://img.shields.io/badge/Python-%3E%3D3.10-3d0185?style=for-the-badge&labelColor=1e023f&logo=python&logoColor=ddd7f9" alt="Python >= 3.10"/></a>
<a href="package.json"><img src="https://img.shields.io/badge/Dependencies-0-3d0185?style=for-the-badge&labelColor=1e023f" alt="Zero dependencies"/></a>
<a href="CHANGELOG.md"><img src="https://img.shields.io/badge/Version-2.3.0-3d0185?style=for-the-badge&labelColor=1e023f" alt="Version 2.3.0"/></a>
<a href="#-32-skills"><img src="https://img.shields.io/badge/Skills-32-3d0185?style=for-the-badge&labelColor=1e023f" alt="32 skills"/></a>
<a href="#-25-specialist-agents"><img src="https://img.shields.io/badge/Agents-25-3d0185?style=for-the-badge&labelColor=1e023f" alt="25 specialist agents"/></a>
</p>

<p>
<img src="https://img.shields.io/badge/Claude_Code-32016e?style=flat-square&labelColor=1e023f" alt="Claude Code"/>
<img src="https://img.shields.io/badge/Codex-32016e?style=flat-square&labelColor=1e023f" alt="Codex"/>
<img src="https://img.shields.io/badge/Cursor-32016e?style=flat-square&labelColor=1e023f" alt="Cursor"/>
<img src="https://img.shields.io/badge/Gemini_CLI-32016e?style=flat-square&labelColor=1e023f" alt="Gemini CLI"/>
<img src="https://img.shields.io/badge/GitHub_Copilot-32016e?style=flat-square&labelColor=1e023f" alt="GitHub Copilot"/>
<img src="https://img.shields.io/badge/Windsurf-32016e?style=flat-square&labelColor=1e023f" alt="Windsurf"/>
<img src="https://img.shields.io/badge/Plain_CLI-32016e?style=flat-square&labelColor=1e023f" alt="Plain CLI"/>
</p>

</div>

Most SEO tools hand you a long report and leave the work to you. Mendserp is an open-source SEO plugin for AI coding agents — Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and Windsurf — that audits every page of your site in seconds, shows a **visual percent summary** first, then every failed check as **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify** with exact copy-paste snippets built from your own title, description and URL, ends with **your next 3 steps**, backed by **32 skills** and **25 specialist agents**, maps your internal-link graph, reads content and images in depth, compares you with a competitor crawl, prioritizes your Search Console data, writes framework-aware fix plans (Next/Astro/WordPress/Shopify/Hugo), then safely applies the deterministic fixes itself: canonical, Open Graph, viewport, `robots.txt`, `sitemap.xml`, and an `llms.txt` generator for AI-search readiness. Every fix starts as a dry-run plan, and a re-audit proves the score moved.

<div align="center">

**Zero setup. Zero API keys. Zero dependencies.** &nbsp;·&nbsp; Node ≥ 20 — or Python ≥ 3.10 for the [Python edition](python/README.md)

</div>

---

## ✦ See it in one glance

Every report opens with a visual percent summary — score, readiness and per-engine bars — before any detail:

```text
Overall score  ██████████░░░░░░░░░░ 51%
Technical      █████████████░░░░░░░ 65%
Content        ████████░░░░░░░░░░░░ 42%
Authority      ░░░░░░░░░░░░░░░░░░░░ 0%
AI-search      ░░░░░░░░░░░░░░░░░░░░ 0%

Google         ███████████░░░░░░░░░ 53%
Bing family    ██████████░░░░░░░░░░ 51%
Yandex         ███████████░░░░░░░░░ 54%
Baidu          ████████████░░░░░░░░ 60%
AI answers     ███████████░░░░░░░░░ 53%
```

Then each failed check is explained A to Z, beginner-proof:

> **Problem:** canonical missing
> **Why it matters:** A canonical tells search engines which URL is the real one, so duplicate versions do not split your ranking.
> **Solution:** `<link rel="canonical" href="https://example.com/about.html">`
> **Steps:** 1. Open the page file. 2. Find `</head>`, paste just above it. 3. Save and deploy.
> **Verify:** Re-run the audit and check that `canonical` now passes — or let Mendserp apply it: `node scripts/fix.mjs ./my-site --base https://example.com --write`

See a real generated example: [examples/demo-report.md](examples/demo-report.md).

---

## ✦ Why Mendserp

- **Audit → auto-fix → verify.** Not another report-only SEO checker: Mendserp applies the safe fixes and re-audits to prove they worked.
- **Works with any AI agent.** One toolkit for Claude Code, Codex, Cursor, Gemini CLI, Copilot and Windsurf — or no AI at all, as a plain CLI.
- **Every engine, not just Google.** Per-engine readiness for Google, Bing/Yahoo/DuckDuckGo/Ecosia, Yandex, Baidu and AI answers, a robots.txt crawler-blocking check (Googlebot, Bingbot, YandexBot, Baiduspider, GPTBot, PerplexityBot, CCBot…), and a step-by-step [ranking playbook](docs/RANKING-PLAYBOOK.md) with submission tables for Search Console, Bing Webmaster, Yandex Webmaster and Baidu Ziyuan.
- **GEO / AEO ready.** Checks AI-search readiness (`llms.txt`, crawler access in `robots.txt`, Schema.org structured data, answer-ready headings) alongside classic SEO, so AI assistants can find and cite your pages.
- **Safe by default.** Dry-run first, diff shown for approval, never auto-merged, never overwrites your existing files.
- **Honest by design.** It never invents meta descriptions, ratings or reviews, and it never promises rankings — items that need real content are marked `MANUAL`.
- **Plain-language reports that actually help.** Every top fix explains why it matters, its impact (high/medium/low) and effort (auto/manual), and every report ends with **Your next 3 steps** — so a site owner who has never heard of SEO still knows exactly what to do next.

---

## ✦ Quick start

```bash
git clone https://github.com/xenzite/mendserp
cd mendserp

# Audit a live page, a file, or a whole site folder (multi-page)
node scripts/audit.mjs https://example.com
node scripts/audit.mjs https://example.com --crawl   # link-following BFS crawl: sitemap seed + internal links
node scripts/audit.mjs https://example.com --crawl --max-pages 500 --max-depth 4 --crawl-delay 200
node scripts/audit.mjs ./my-site --base https://example.com
node scripts/audit.mjs ./my-site --base https://example.com --html report.html
node scripts/audit.mjs ./my-site --base https://example.com --csv report.csv  # spreadsheet-ready CSV report

# Graph + Fix intelligence (v1.0): link graph + visual map, content, images, framework plan
node scripts/intel.mjs all ./my-site --base https://example.com --map link-map.html
node scripts/audit.mjs ./my-site --base https://example.com --intel   # same, inside the audit report
node scripts/intel.mjs compare you.json competitor.json              # two crawls, head-to-head
node scripts/intel.mjs search queries.csv --previous last-month.csv  # GSC/Bing: priority, striking distance, decay
node scripts/fix.mjs ./my-site --base https://example.com --framework next --redirects pairs.csv  # dry-run plan

# Drift: save a baseline, compare later — what got fixed, what regressed
node scripts/audit.mjs https://example.com --crawl --json > baseline.json
node scripts/drift.mjs baseline.json current.json

# IndexNow: tell Bing/Yandex-family engines a URL changed (dry-run unless --write)
node scripts/indexnow.mjs https://example.com/changed-page --key YOUR_KEY

# See the fix plan (writes nothing)
node scripts/fix.mjs ./my-site --base https://example.com

# Apply it
node scripts/fix.mjs ./my-site --base https://example.com --write

# Workflow (v1.1): npx bin, MCP server, GitHub Action + SARIF, project config, proof suite
npx mendserp https://example.com          # v2 URL-only zero-input auto audit (default)
npx mendserp audit ./my-site --base https://example.com   # or: node bin/mendserp.mjs audit ...
npx mendserp ./my-site --base https://example.com         # shorthand for audit
node scripts/mcp.mjs                                      # MCP stdio server: audit/fix-plan/drift/crawl/intel
node scripts/audit.mjs ./my-site --base https://example.com --ci --fail-under 80 --sarif mendserp.sarif --pr-comment comment.md
node scripts/benchmark.mjs --proof                        # golden Next/Astro/WP/SPA/ecommerce/local, stability + false positives
# mendserp.config.json next to your site: ignore globs, suppressions with reasons, weights, custom checks

# Logs + AI (v1.2): local log analysis, AI citability/bots, CWV lab, extraction, monitoring
node scripts/intel.mjs logs access.log --sitemap sitemap.xml --robots robots.txt  # Apache/Nginx/Cloudflare/Vercel, local only
node scripts/intel.mjs ai-bots access.log --robots robots.txt                     # AI search/training/user x robots verdict
node scripts/intel.mjs citability ./my-site --base https://example.com            # per-page score + exact fixes
node scripts/intel.mjs cwv https://example.com                                    # own Chrome lab LCP/CLS/TBT + assets
MENDSERP_PSI_KEY=your-key node scripts/intel.mjs cwv https://example.com --psi    # + CrUX FIELD data (your key, BYOK)
node scripts/intel.mjs extract ./my-site --rule heading=css:h1 --csv out.csv      # CSS/regex extraction
node scripts/intel.mjs monitor-plan https://example.com --write                   # local cron + CI alert plan
node scripts/audit.mjs ./my-site --base https://example.com --logs access.log --citability --cwv

# Depth + Distribution (v1.3): migration, 404 monitor, a11y/security/local/ecommerce,
# llms.txt, prompt spot-check + BYOK (dry-run default), plugins, client reports, i18n
node scripts/intel.mjs migration old-urls.txt new-urls.txt --redirects map.csv --map-out redirects.csv
node scripts/intel.mjs not-found access.log --known-urls sitemap.xml --map-out redirects.csv
node scripts/intel.mjs a11y ./my-site && node scripts/intel.mjs security https://example.com
node scripts/intel.mjs local ./my-site && node scripts/intel.mjs ecommerce ./my-site
node scripts/intel.mjs llms ./my-site --base https://example.com --write
node scripts/intel.mjs prompts --brand "Your Brand" --domain example.com   # BYOK sample, dry-run plan
node scripts/intel.mjs byok commoncrawl example.com                        # Tier-D BYOK, dry-run default
node scripts/audit.mjs ./my-site --depth --client-report client.html --client "Acme Ltd" --lang es
# Content + keyword suggestions (v1.4): what to write next, which keywords to target
# Suite (v1.5): 100 functions — intel functions|suite|backlinks|ranks|citations|analytics|reviews|feed|generate|dashboard|roadmap
node scripts/intel.mjs keywords ./my-site --search gsc-queries.csv   # no invented volume; your real data only
node scripts/audit.mjs ./my-site --keywords                          # problems + content plan inside the audit

# Phase C (v2.3): 22 new page checks (charset, theme-color, manifest, absolute og/canonical,
#   noopener, descriptive anchors, duplicate ids, iframe/button names, skip link, lazy/srcset/
#   WebP images, preconnect, font-display, meta-refresh, inline handlers, hash links) — docs/PHASE-C.md
# Phase A+B (v2.1-v2.2): security grade, competitor compare, priority quick wins, API mode,
# trust/checkout/GEO/intent/cannibalization/privacy/page-experience checks, platform fix guides
npx mendserp compare https://you.example https://rival.example
npx mendserp serve --port 8787                              # POST /v2/audits (SSRF-guarded)
npx mendserp phase-b vault-save audit.json                  # offline vault; also snapshot/diff/share-card/watch/tasks/portal/monthly
# Guides: docs/PHASE-A.md · docs/PHASE-B.md — free core stays strong, no subscription

# Python edition — core audit, stdlib only (same check ids/weights, comparable scores)
python3 python/mendserp.py https://example.com
python3 python/mendserp.py ./my-site --json
```

---

## ✦ Install in your AI tool

Each tool gets its native instruction file, all pointing at the same **32 skills** in [`skills/`](skills/) and **25 specialist agents** in [`agents/`](agents/README.md).

| AI tool | Instruction file |
| --- | --- |
| Claude Code | `.claude-plugin/plugin.json` + `skills/` |
| Codex | `AGENTS.md` |
| Cursor | `.cursor/rules/mendserp.mdc` |
| Gemini CLI | `GEMINI.md` |
| GitHub Copilot | `.github/muse-instructions.md` |
| Windsurf | `.windsurf/rules/mendserp.md` |
| Any AI / no AI | Plain CLI — `node scripts/audit.mjs <url\|dir>` |
| Any MCP client | MCP stdio server — `node scripts/mcp.mjs` ([docs/MCP.md](docs/MCP.md)) |

Full per-tool setup: **[docs/INSTALL.md](docs/INSTALL.md)** — then just ask your agent: *"Run an SEO audit on my site and fix what's safe."*

---

## ✦ 32 skills

Mendserp ships **32 skills** in [`skills/`](skills/) — one focused playbook per SEO job, from a 60-second audit to drift monitoring after every deploy. Every skill leads with the **visual percent summary**, then **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**, and never guarantees rankings.

`seo-accessibility` · `seo-ai-citation` · `seo-analytics` · `seo-backlinks` · `seo-competitor` · `seo-content` · `seo-drift` · `seo-duplicate` · `seo-ecommerce` · `seo-fix` · `seo-geo` · `seo-hreflang` · `seo-images` · `seo-internal-links` · `seo-keywords` · `seo-local` · `seo-mobile` · `seo-news` · `seo-performance` · `seo-plan` · `seo-programmatic` · `seo-quick` · `seo-rank` · `seo-redirects` · `seo-schema` · `seo-security` · `seo-sitemap` · `seo-social-meta` · `seo-technical` · `seo-video` · `seo-voice`

Ask your agent in plain words — *"check my hreflang"*, *"compare me with a competitor"*, *"did this deploy break SEO?"* — and it picks the matching skill. Highlights: `seo-quick` (fast audit), `seo-fix` (safe auto-fix), `seo-drift` (baseline compare), `seo-geo` + `seo-ai-citation` (AI answers), `seo-rank` (every search engine).

---

## ✦ 25 specialist agents

Mendserp ships **25 specialist agents** in [`agents/`](agents/README.md) — each with one job, no filler duplicates (Core Web Vitals + page speed merge into `seo-performance`, hreflang + multilingual into `seo-international`, AI citation into `seo-geo`). Every agent runs the audit first, leads with the **visual percent summary**, then reports **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**. Only `seo-fixer` edits, dry-run first, with your approval.

`seo-technical` · `seo-content` · `seo-schema` · `seo-geo` · `seo-performance` · `seo-local` · `seo-ecommerce` · `seo-international` · `seo-backlinks` · `seo-fixer` · `seo-keyword` · `seo-competitor` · `seo-images` · `seo-video` · `seo-news` · `seo-app-store` · `seo-accessibility` · `seo-security` · `seo-analytics` · `seo-conversion` · `seo-internal-linking` · `seo-duplicate-content` · `seo-redirects` · `seo-mobile` · `seo-crawl-indexing`

Install for Claude Code: `cp agents/seo-*.md .claude/agents/` in your project (or `~/.claude/agents/` for all projects), then ask for a specialist by name — full guide in [agents/README.md](agents/README.md). Other AIs can follow any agent file as a prompt.

---

## ✦ Features

| Area | What Mendserp does |
| --- | --- |
| 32 skills | One playbook per job — audit, fix, schema, GEO/AI citation, keywords, competitor, hreflang, sitemap, social meta, voice, programmatic, drift and more; see [`skills/`](skills/) |
| 25 specialist agents | Technical, content, schema, GEO/AI-search, performance, local, e-commerce, international, backlinks, fixer, keyword, competitor, images, video, news, app-store, accessibility, security, analytics, conversion, internal linking, duplicate content, redirects, mobile, crawl/indexing — see [agents/README.md](agents/README.md) |
| SEO audit | 31 checks scored out of 100 (weights published in [docs/SCORING.md](docs/SCORING.md); a `noindex` or blocked search crawler is a 🔴 critical warning that caps the score at 49): title/meta presence **and length**, canonical + canonical-match, viewport, `lang`, Open Graph, Twitter card, single H1, heading order, image alt + dimensions, favicon + sizes, indexability, HTTPS, page weight, render-blocking scripts, hreflang validity + reciprocal/x-default site check, JS-rendering shell warning (Next/Nuxt/Astro/Angular/Vite SPA), schema types, thin-content word count, internal/external links, robots.txt crawler blocking |
| Rendered diff (optional) | `--render` renders the page in your system Chrome/Chromium (headless, nothing downloaded, zero dependencies stay zero) and diffs served HTML vs post-JavaScript DOM — words/links/images and title/meta/canonical/H1/social tags marked only-rendered when crawlers reading raw HTML would miss them. The score still grades the served HTML; no Chrome installed = audit runs as before with setup instructions |
| Crawler (v0.9) | `--crawl` is a real link-following BFS crawler: sitemap seed (index recursion) + internal links, per-URL status, redirect chain/loop, `X-Robots-Tag`, compression, canonical chain/loop, crawl depth, orphan pages, deep sitemap/robots/schema validation (required fields, deprecated types, rich-result eligibility). Crawl section with visual percent + Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify + proof in Markdown/HTML/JSON/CSV/CI |
| Link graph + visual map (v1.0) | `intel graph`: in/out links, click depth, orphans, iterative link score (strongest = 100), anchor-quality scoring (generic/empty/over-optimized), and a standalone HTML map (`--map`) — columns = depth, circle size = link score, red = orphan |
| Framework-aware fix (v1.0) | `intel fix-plan` / `fix --framework`: Next.js Metadata, Astro SEO props, WordPress Yoast/Rank Math field map, Shopify Liquid, Hugo front matter — plus redirect maps (Netlify/Apache/Nginx/Next/WordPress), internal-link suggestions, schema generate + validate, and image dimensions measured from local files. Dry-run diff, writes only new files under `mendserp-fixes/`, never auto-merged, never invented |
| Content intelligence (v1.0) | `intel content`: near-duplicate detection (5-word shingles), keyword cannibalization, thin content, readability (Flesch), direct-answer score, entities, E-E-A-T signals |
| Image depth (v1.0) | `intel images`: format (WebP/AVIF vs legacy), file size, intrinsic vs displayed size, oversized, lazy-load, srcset/sizes, LCP preload/fetchpriority, alt + dimensions |
| Competitor compare (v1.0) | `intel compare you.json rival.json`: two crawls head-to-head — scores, readiness, per-check pass rates, biggest gaps, wins, schema-type gap |
| Search data priorities (v1.0) | `intel search queries.csv`: Google Search Console / Bing Webmaster CSV import — priority list, striking distance (positions 4-20), CTR gap, content decay vs a previous export |
| SSRF guard | Every remote fetch (first URL and every redirect hop) refuses localhost/private/loopback/link-local/metadata addresses, including hostnames resolving to them; timeout + size caps, robots respected, per-host rate limit (`--crawl-delay`). `--allow-private` only for your own local dev server |
| Multi-page site audit | Point it at a folder: every `.html` page audited (up to 100), per-page scores + one site score, duplicate title/description detection, broken internal links |
| Auto-fix | Deterministic fixes applied to **every page** of your site folder: per-page canonical + `og:url`, viewport, Open Graph/Twitter tags from each page's own title and description, `lang` — per-file dry-run diff first, `--write` to apply |
| `robots.txt` / `sitemap.xml` | Generates both when missing; never overwrites existing ones |
| `llms.txt` generator | Creates an `llms.txt` so AI assistants can discover and cite your content |
| GEO / AEO optimization | AI-search readiness checks: `llms.txt`, AI crawler access, structured data, answer-ready structure |
| Schema.org | Validates JSON-LD; fix mode writes a `suggested-schema.json` WebSite/Organization skeleton from your existing site name for review — never injected automatically |
| Ranking readiness | Every report groups scores into **Technical / Content / Authority / AI-search** plus **per-engine readiness** for Google, the Bing family (Bing, Yahoo, DuckDuckGo, Ecosia), Yandex, Baidu and AI answers (ChatGPT, Perplexity, Gemini, Copilot) |
| Ranking playbook | [docs/RANKING-PLAYBOOK.md](docs/RANKING-PLAYBOOK.md) + `seo-rank` skill: keyword intent, E-E-A-T, Core Web Vitals, per-engine submission (Search Console, Bing Webmaster, Yandex Webmaster, Baidu Ziyuan, IndexNow), robots.txt crawler choices, hreflang, honest backlinks, local SEO, GEO/AEO, 30-60-90 day plan |
| CSV report | `--csv report.csv` writes one row per check — opens in Excel/Sheets, ready for clients, tickets or CI artifacts |
| Drift / baseline compare | Save an audit as a dated baseline (`--json > baseline.json`), then `node scripts/drift.mjs baseline.json current.json` shows score movement, fixed checks, new regressions and still-failing items — exit code `1` on regression, CI-friendly. **Proof traceability:** every check carries a `proof` trace (page → observed → exact change → verify) in JSON/Markdown/HTML/CSV, and drift shows per-page before/after observed values with weight attribution — trace an improvement to a specific change, not just a score moving (checklist proof, not a ranking claim) |
| IndexNow submit | `node scripts/indexnow.mjs <url> --key YOUR_KEY` notifies Bing/Yandex-family engines that a URL changed; dry-run by default, `--write` to submit, key stays yours (flag or `INDEXNOW_KEY`) |
| Reports | Visual percent summary first (█░ bars in Markdown, gauge + bars in the self-contained HTML report), then every failed check as Problem → **Evidence** (exact page + what was observed) → Why → Solution code → Steps 1-2-3 → Verify with copy-paste snippets and fix commands; `--json` carries the same fields for agents and scripts |
| GitHub Action + SARIF (v1.1) | Composite action ([`action.yml`](action.yml)): score/baseline gate, update-in-place PR comment, SARIF for code scanning, report artifacts — copy [examples/github-action.yml](examples/github-action.yml); CLI flags `--sarif` / `--pr-comment`. See [docs/GITHUB-ACTION.md](docs/GITHUB-ACTION.md) |
| MCP server (v1.1) | Model Context Protocol over stdio for any MCP client (Claude Code, Codex, Cursor, VS Code, Windsurf, Gemini): tools `audit`, `fix-plan` (dry-run only), `drift`, `crawl`, `intel`. See [docs/MCP.md](docs/MCP.md) |
| npm / npx (v1.1) | `npx mendserp audit ./dist` — bin entry with audit shorthand, zero dependencies (package publish is an owner step; the clone route works today) |
| Project config (v1.1) | `mendserp.config.json`: ignore globs, suppressions with written reasons (shown, never hidden), weight overrides, custom checks. See [docs/CONFIG.md](docs/CONFIG.md) |
| Log analyser (v1.2) | `intel logs access.log --sitemap sitemap.xml --robots robots.txt`: Apache/Nginx combined, Cloudflare Logpush + Vercel JSON, Google/Bing/AI bots, crawl waste (404/5xx/redirect/asset/junk-param), orphan + uncrawled vs sitemap/crawl, UA-spoof warnings. **Local only — logs never leave your machine.** See [docs/LOGS-AI.md](docs/LOGS-AI.md) |
| AI citability + AI bots (v1.2) | `intel citability ./dist`: per-page 0-100 weighted score (direct answer, question headings, lists/tables, stats, citations, schema, author/date, chunkability) with the exact fix per gap — readiness, never a citation guarantee. `intel ai-bots access.log --robots robots.txt`: AI-search vs ai-user vs ai-training fetchers crossed with robots.txt allowed/blocked |
| CWV lab + field (v1.2) | `intel cwv <url>`: Mendserp's own headless-Chrome lab (CDP, zero deps, nothing downloaded) — LCP/CLS/TBT + cache/compression/image asset fixes, honestly labelled LAB. `--psi` adds PageSpeed Insights **FIELD** (CrUX) data with **your** key (`MENDSERP_PSI_KEY`, BYOK; never stored/printed) |
| Custom extraction (v1.2) | `intel extract ./dist --rule heading=css:h1 --rule prices='regex:/\$(\d+)/' --csv out.csv`: CSS-selector subset + regex rules → CSV/JSON, empty matches flagged |
| Monitoring/alerts (v1.2) | `intel monitor-plan <url>` generates local-cron + GitHub Actions drift monitoring; `intel monitor baseline.json current.json --send --ci` generates webhook/Telegram/email payloads (env placeholders, never secret values) and sends **only** when env is configured and drift alerts |
| Migration + 404 monitor (v1.3) | `intel migration old.txt new.txt --redirects map.csv --verify --base https://new`: kept/moved/**lost** URLs, chain/loop/duplicate/missing-target detection, closest-live-page redirect suggestions with confidence (never guessed below the floor), map export (CSV/Netlify/Apache/Nginx/Next/WordPress). `intel not-found access.log --known-urls sitemap.xml`: 404s by hits with suggested redirects. See [docs/DEPTH.md](docs/DEPTH.md) |
| Accessibility + security depth (v1.3) | `intel a11y ./dist`: static-HTML checks (lang, alt, labels, link/button names, heading order, tabindex, duplicate ids, aria-hidden focusables, inline contrast, skip link) — honestly not a WCAG certification. `intel security <url>`: HSTS/CSP/nosniff/clickjacking/referrer/permissions/COOP, disclosure banners, cookie flags, exact header snippets |
| Local / e-commerce depth (v1.3) | `intel local`: LocalBusiness completeness + **NAP consistency** (schema vs visible phone/name/address). `intel ecommerce`: Product completeness, price/stock schema-vs-page mismatch, ratings without counts, faceted-navigation strategy, pagination canonical traps. MANUAL placeholders — never invented facts |
| Prompt spot-check + llms.txt (v1.3) | `intel prompts --brand X --domain example.com`: ask OpenAI/Claude/Perplexity/Gemini with **your** key (env only, dry-run default, SAMPLE-labelled — not visibility tracking). `intel llms ./dist --write`: generate from your real pages + validate structure/dead links, with the honest limit stated (not a ranking factor) |
| Plugins + client reports + i18n (v1.3) | Community checks from local files in config (`"plugins": ["./my-checks.mjs"]`, [docs/PLUGINS.md](docs/PLUGINS.md)); print/PDF-ready client report with logo slot + **job-numbered fix list** (`--client-report`); localized core summaries `--lang bn\|es\|hi\|pt\|fr\|de` |
| Content + keyword suggestions (v1.4) | `intel keywords ./dist [--search gsc.csv]` / `audit --keywords`: which content to write or expand next and which keywords to target, mined from your own titles/headings/anchors/URLs with intent, relative priority and evidence per phrase; per-page primary keyword + problems + next content action; cannibalization; content plan. **No invented search volume** — demand is labelled not measured unless you supply your own Search Console/Bing export, then only your real impressions/position are shown. See [docs/KEYWORDS.md](docs/KEYWORDS.md) |
| Tier-D BYOK interfaces (v1.3) | `intel byok commoncrawl\|openpagerank\|dataforseo\|rank example.com`: dry-run plans with cost + limits first, live only with your env key + `--live`, source/time-labelled, missing fields stay null — no invented data |
| Proof suite (v1.1) | `node scripts/benchmark.mjs --proof`: frozen golden fixtures (Next/Astro/WordPress/SPA/ecommerce/local) audited repeatedly — score stability, exact failed-check sets, false-positive/negative count, pages/sec |
| Performance | Crawl fetches level-by-level with a concurrency limit (default 4, `--concurrency`) and a per-host rate limit (default 100 ms, `--crawl-delay`; robots `Crawl-delay` honoured), folder audits read pages in parallel; `npm run benchmark` shows pages/sec on your machine |
| Python edition | [python/mendserp.py](python/README.md): the core audit (title/meta/canonical/viewport/lang/Open Graph/Twitter/H1/alt/schema/robots/sitemap/llms/favicon/indexability/HTTPS) in stdlib-only Python ≥ 3.10, same check ids and weights as Node, `--json` included |
| Safety | No API keys, no dependencies, no invented content, no ranking guarantees |

---

## ✦ Report-only tools vs audit + fix + verify

| | Report-only SEO tools | Mendserp |
| --- | --- | --- |
| Output | A list of problems | Problems **and** the safe fixes, applied |
| Effort after the audit | You edit every file by hand | Dry-run plan → approve → `--write` |
| Proof | Re-run and compare manually | Built-in re-audit shows the score before/after |
| AI-search (GEO/AEO) | Often an afterthought | `llms.txt`, crawler access and schema checked by default |
| Setup | Accounts, API keys, dashboards | Clone and run — Node ≥ 20, or Python ≥ 3.10 for the core audit |

---

## ✦ Use cases

- **Indie makers and hobby developers** shipping a site and wanting the SEO basics done right in minutes.
- **AI-agent users** who want their Claude Code / Codex / Cursor session to fix SEO, not just describe it.
- **Small businesses and local sites** that need canonical, Open Graph, sitemap and `robots.txt` without hiring an agency.
- **Non-technical site owners** who want plain English, not SEO jargon.
- **Pre-launch checks** in a script or CI step via `--json` output.

---

## ✦ FAQ

**Does Mendserp work with Codex, Cursor and Gemini, or only Claude Code?**
All of them. Mendserp ships native instruction files for Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and Windsurf, plus a plain CLI that any AI (or human) can run. See [docs/INSTALL.md](docs/INSTALL.md).

**Do I need an API key?**
No. Zero API keys, zero dependencies — just Node ≥ 20, or Python ≥ 3.10 for the [Python edition](python/README.md) core audit.

**Does it guarantee Google ranking or AI-search citations?**
No, and be careful with any tool that promises that. Mendserp fixes the technical checklist items that search engines and AI assistants look for; rankings also depend on your content, links and competition. The score is a checklist result, not a ranking guarantee.

**What does the auto-fix actually change?**
Only deterministic, safe things: viewport, canonical, Open Graph/Twitter tags built from your existing title and description, `lang`, and generated `robots.txt` / `sitemap.xml` / `llms.txt` when missing. It never overwrites existing files and never invents content — anything needing real writing is marked `MANUAL`. Fixes are dry-run by default; nothing is written without `--write`.

**What is `llms.txt`, and why generate one?**
`llms.txt` is a plain-text file that helps AI assistants discover and cite your site's key pages — part of GEO/AEO (AI-search) readiness, alongside crawler access in `robots.txt` and Schema.org structured data.

**What does the report actually tell me?**
Not just a score: the report opens with visual percentage bars, then every failed check shows the problem, why it matters, the exact copy-paste solution code, numbered steps for beginners, and how to verify — plus the exact fix command for anything Mendserp can apply itself. It ends with **Your next 3 steps**.

**Can I track SEO over time or share results with a client?**
Yes. Save a baseline with `--json > baseline.json`, re-audit later, and `scripts/drift.mjs` compares them — fixed, regressed and still-failing checks with before/after percent bars. For clients and spreadsheets, `--csv report.csv` exports every check as a row.

**How do I tell search engines a page changed?**
`node scripts/indexnow.mjs https://example.com/changed-page --key YOUR_KEY` submits the URL via IndexNow (Bing/Yandex family). It is a dry-run unless you add `--write`, and it needs your own IndexNow key file hosted on your domain — see [docs/COMMANDS.md](docs/COMMANDS.md).

**What language is the report in?**
Plain English by default; add `--lang bn|es|hi|pt|fr|de` for a localized core summary section (score + fix-first list). Community locales are welcome — see [docs/DEPTH.md](docs/DEPTH.md).

**Can I hand results to a client or team?**
Yes — `--client-report client.html` writes a print/PDF-ready report with your logo slot, executive summary and a job-numbered fix list (JOB-001…) with owner/done fields. See [docs/DEPTH.md](docs/DEPTH.md).

**Does it check migrations, accessibility, security headers, local/e-commerce depth?**
Yes (v1.3): `intel migration`, `intel not-found`, `intel a11y`, `intel security`, `intel local`, `intel ecommerce` — or `audit --depth` to append them. Limits are stated in every report (static HTML is not a WCAG audit; headers are not a penetration test).

**Proof?**
A recorded real-site case study (ZoliCart homepage 75 → 92 with per-check before/after), the deterministic golden-fixture proof suite, and benchmark notes live in [docs/PROOF.md](docs/PROOF.md). Demo recording script: [docs/DEMO.md](docs/DEMO.md).

---

## ✦ Why Node, zero dependencies

Could Mendserp be written in Rust or C++ and parse HTML faster per page? Yes — a compiled binary would win a raw parsing race. We chose Node with **zero dependencies** anyway, on purpose:

- **Install friction kills agent tools.** Mendserp's users are AI coding agents and the people driving them. Node is already installed wherever Claude Code, Codex, Cursor, Gemini CLI, Copilot or Windsurf run, so Mendserp works the second you clone it — no compiler, no binary download per OS/architecture, no `npm install` of a dependency tree, no supply-chain risk from packages we do not control.
- **The bottleneck is the network, not the parser.** Auditing a live site spends its time waiting on HTTP. Mendserp attacks that directly: the BFS crawler fetches each depth level in parallel with a concurrency limit (`--crawl`, default 4 at a time) plus a polite per-host rate limit, and `robots.txt` / `sitemap.xml` / `llms.txt` are fetched once. Local folder audits read pages in parallel too.
- **It is already fast where it counts.** Run `npm run benchmark` — on a typical machine the audit core processes thousands of fixture pages per second in-process, so a 100-page site audit is dominated by fetching, not checking.

Strength here is **reach + speed**: the fastest tool is the one that runs everywhere, instantly, inside the agent you already use. That is also why there is now a [Python edition](python/README.md): the core audit in stdlib-only Python for projects and CI images where Python is present but Node is not — same checks, same weights, same plain-English help.

---

## ✦ Safety rules

- **Dry-run by default.** Nothing is written without `--write`, and agents show the diff for approval. Never auto-merged.
- **Never invents content.** No fake meta descriptions, ratings, prices or reviews. Things that need real content are marked `MANUAL`.
- **Never overwrites** your existing `robots.txt`, `sitemap.xml` or `llms.txt`.
- A score is a checklist result, **not a ranking guarantee**. No tool can promise Google or AI-search placement.

---

## ✦ Develop

```bash
npm test     # node --test, fixture sites included
python3 -m unittest discover -s python -v  # Python edition tests
npm run demo # regenerate examples/demo-report.md
npm run benchmark # audit throughput on fixtures, pages/sec
npm run proof     # deterministic golden-fixture proof suite
```

---

<div align="center">

### ✦ Author

Built by **Manjorul Islam Rifat** ([@xenzite](https://github.com/xenzite)) — a hobby developer who builds small tools that finish the job, not just describe it.

**License:** [MIT](LICENSE) &nbsp;·&nbsp; © 2026 Manjorul Islam Rifat (Xenzite)

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:3d0185,50:32016e,100:1e023f&height=140&section=footer" alt="" width="100%"/>

</div>
