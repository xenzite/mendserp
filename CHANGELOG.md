# Changelog

## 0.8.3 — 2026-12-23
- **CI gate** (from Reddit feedback: "a clean JSON output + non-zero exit code on regressions would be the biggest thing for me, so i can drop it straight into CI on deploys"): `node scripts/audit.mjs <target> --ci` prints only clean, stable JSON (`schemaVersion: 1` — score, summary counts, readiness/engines, per-page checks with proof; no parsed-HTML blob, no duplicated top-fixes) and exits `1` when the gate fails. `--baseline baseline.json` fails on any check that regressed pass → fail vs the saved baseline (clean `--ci` output or old full `--json` both work as baselines, and the JSON `gate.regressions` list carries before/after proof per regression); `--fail-under 80` fails below a score threshold; plain `--ci` fails on any critical check. Gate reasons go to stderr so stdout stays parseable. `--baseline`/`--fail-under` also work without `--ci`. Node edition; the Python edition keeps `--json`.
- Version 0.8.3 across package.json, plugin.json and the Python edition. Tests: Node 31, Python 12.

## 0.8.2 — 2026-12-22
- **Proof traceability** (from Reddit feedback: "when it says a page improved, can it show me exactly what changed and why?"): every check now carries a `proof` trace in JSON — page, observed value, evidence, recommendation, exact change, why, verify. Markdown/HTML reports gain a **Proof trace** table (recommendation → page → observed → exact change) for every failed check instance; CSV gains `proof_page`/`proof_observed`/`proof_exact_change` columns.
- **Drift with before/after proof:** `scripts/drift.mjs` now compares per page + per check, not just check ids. Fixed/regressed/still-failing entries name the page, before/after observed values, and the exact change that was recommended, plus weight attribution explaining why the score moved — with the honest limit stated: this proves the checklist state changed, not ranking/traffic causation. `--json` includes `transitions` and `attribution`.
- **Fix dry-run diff:** planned additions now show `- (missing before)` / `+ <exact line>` per page, and new files (robots.txt/sitemap.xml/llms.txt) show their full before/after content diff before anything is written.
- Tests: Node 30, Python 12.

## 0.8.1 — 2026-12-22
- **Renamed to Mendserp** (formerly Ranklume; the old name collided with an unrelated UK SEO service at ranklume.com). Repository: https://github.com/xenzite/mendserp
- **Optional `--render` headless diff** (Node edition): `node scripts/audit.mjs <url|file|dir> --render` renders the page in a system Chrome/Chromium you already have and diffs served HTML vs post-JavaScript DOM — words/links/images plus title, meta description, canonical, H1, Open Graph, Twitter, lang, viewport and schema types, each marked same / only-rendered / only-served / changed, with a plain verdict. Core stays lightweight raw HTML with zero dependencies: nothing is downloaded, `--chrome /path` or `MENDSERP_CHROME` points at your browser, and with no Chrome installed the audit still runs and prints clear setup instructions. The score still grades the served HTML. Markup inside `<script>` strings no longer counts as served headings/links/images. Tests: Node 29, Python 12.

## 0.8.0 — unreleased
- **Trust release (Phase A).** Scoring weights rebalanced and published with reasoning in `docs/SCORING.md`: `noindex` and blocked search crawlers are now 🔴 **critical** warnings that cap the score at 49; `llms.txt` drops from weight 5 to 1 with an honest note (Google has said it does not use it). Every check carries `severity` and `evidence` (exact page + what was observed) in Markdown, HTML, CSV and JSON reports.
- **JS-rendering warning** (`js-rendering` check, Node + Python): detects empty JavaScript shells (near-zero served words + empty `#root`/`#__next`-style container + script bundles) and gives framework-specific fixes for Next.js, Nuxt, Astro, Angular and Vite SPAs. Server-rendered pages pass — Mendserp still reads served HTML and says so.
- **Fix mode now fixes every page** of a site folder, not just the home page: per-page canonical + `og:url`, viewport, Open Graph/Twitter from each page's own title/description, `lang`. Dry-run prints a per-file diff (`+` lines per file); MANUAL items are grouped with affected pages. Idempotent; existing robots/sitemap/llms never overwritten; nothing invented.
- **Hreflang depth:** per-page checks now catch relative URLs, duplicate codes and missing self-reference; a site-wide `hreflang-reciprocal` check verifies every audited alternate links back and an `x-default` exists (alternates outside the audited pages are reported as unverified, not failed).
- Version 0.8.0 across package.json, plugin.json and the Python edition (same core weights, critical cap, evidence and JS-shell check). Tests: Node 25, Python 12.

## 0.7.0 — unreleased
- 31 skills in `skills/`: seo-accessibility, seo-ai-citation, seo-analytics, seo-backlinks, seo-competitor, seo-content, seo-drift, seo-duplicate, seo-ecommerce, seo-fix, seo-geo, seo-hreflang, seo-images, seo-internal-links, seo-keywords, seo-local, seo-mobile, seo-news, seo-performance, seo-plan, seo-programmatic, seo-quick, seo-rank, seo-redirects, seo-schema, seo-security, seo-sitemap, seo-social-meta, seo-technical, seo-video, seo-voice. One focused playbook per SEO job; every skill leads with the visual percent summary, then Problem → Why → Solution code → Steps 1-2-3 → Verify, and never guarantees rankings.
- 25 specialist agents in `agents/` (see 0.6.0) now documented alongside the skills in the README, with Skills-31 / Agents-25 badges.
- CSV report: `node scripts/audit.mjs <target> --csv report.csv` writes one row per check instance — spreadsheet/CI friendly, opens in Excel/Sheets.
- Drift / baseline compare: save a dated baseline (`node scripts/audit.mjs <target> --crawl --json > baseline.json`), then `node scripts/drift.mjs baseline.json current.json` shows before/after percent bars, score delta, fixed checks, new regressions and still-failing items (`--json` for machines; exit code `1` when anything regressed).
- IndexNow submit: `node scripts/indexnow.mjs <url> --key YOUR_KEY` notifies Bing/Yandex-family engines that a URL changed. Dry-run by default; `--write` submits. Needs your own IndexNow key file at `https://<host>/<key>.txt` (key via `--key` or `INDEXNOW_KEY`, never stored).
- Version 0.7.0 across package.json, plugin.json and the Python edition. README keeps the premium deep-purple design; no ranking guarantees anywhere.

## 0.6.0 — unreleased
- 25 specialist agents in `agents/`: seo-technical, seo-content, seo-schema, seo-geo (AI search), seo-performance, seo-local, seo-ecommerce, seo-international, seo-backlinks, seo-fixer, seo-keyword, seo-competitor, seo-images, seo-video, seo-news, seo-app-store, seo-accessibility, seo-security, seo-analytics, seo-conversion, seo-internal-linking, seo-duplicate-content, seo-redirects, seo-mobile, seo-crawl-indexing. Claude Code subagent format (frontmatter name/description/tools/model + system prompt), each genuinely distinct — overlaps merged (Core Web Vitals + page speed → seo-performance, hreflang + multilingual → seo-international, canonical strategy → seo-duplicate-content, AI citation → seo-geo, robots/sitemap depth → seo-crawl-indexing). Every agent runs the Mendserp audit first, leads with the visual percent summary, reports Problem → Why → Solution code → Steps 1-2-3 → Verify plus next 3 steps, and never guarantees rankings. 24 are read-only; only seo-fixer edits (dry-run → approval → `--write` → re-audit).
- `agents/README.md` index with install instructions (copy to `.claude/agents/` per project or `~/.claude/agents/` globally; other AIs follow an agent file as a prompt). README gains a "25 specialist agents" section; docs/INSTALL.md gains an agents section.

## 0.5.0 — unreleased
- Problem → Solution reports: every failed check (not just the top 10) now carries `problem`, `why`, `solution` (exact copy-paste snippet built from your own title/description/URL — canonical tag, Open Graph tags, robots.txt/sitemap.xml/llms.txt content, H1, schema skeleton, meta length guidance with your current text), numbered beginner `steps` (where to paste: head/body/file path, what to change), and `verify` (re-run audit command, view-source, Rich Results Test, Search Console). Auto-fixable checks include the exact `scripts/fix.mjs` dry-run + `--write` command. Same fields in Markdown, HTML and `--json` (per-page instances kept in JSON).
- Visual percentages: Markdown reports open with a Visual summary of █░ progress bars (overall score, Technical/Content/Authority/AI-search, per-engine readiness); readiness tables carry bars too. HTML report adds a score bar under the gauge and inline-CSS bars for every readiness/engine row (no external assets). Python report gets the score bar.
- AGENTS.md and all skills instruct any AI using Mendserp to present the visual percent summary first, then Problem → Why → Solution code → Steps 1-2-3 → Verify per failed check.
- Python edition: same `problem`/`solution`/`steps`/`verify`/`command` fields for the core checks, in report and `--json`.

## 0.4.0 — unreleased
- Python edition: `python/mendserp.py` — stdlib-only Python ≥ 3.10 port of the core audit (title, meta description, canonical, viewport, lang, Open Graph, Twitter card, single H1, image alt, Schema.org JSON-LD, robots.txt, sitemap.xml, llms.txt, favicon, indexability, HTTPS) with the same check ids and weights as Node, score /100, top fixes with why/impact/effort, next-3-steps report, and `--json`. CLI: `python3 python/mendserp.py <url|file|dir>`. No dependencies, no API keys.
- `python/README.md` (which edition to use) and `python/test_mendserp.py` (`python3 -m unittest discover -s python`), sharing the Node fixture sites: good site 100/100, bad site 15/100 in both editions.
- README: Node + Python editions documented side by side.

## 0.3.1 — unreleased
- Performance: live-site crawl mode (`audit <url> --crawl`) fetches sitemap pages in parallel with a concurrency limit (default 8, `--concurrency` to change); robots.txt/sitemap.xml/llms.txt are fetched once and cached in memory per process; folder audits read pages in parallel; attribute-regex caching in the parser.
- `scripts/benchmark.mjs` (`npm run benchmark`) measures audit/report throughput on the fixture sites in pages/sec — no network, so it shows parser speed honestly.
- README: "Why Node, zero dependencies" — raw Rust/C++ speed vs install friction for AI-agent users; strength is reach + speed.

## 0.3.0 — unreleased
- Ranking playbook (`docs/RANKING-PLAYBOOK.md`) + `seo-rank` skill: everything needed to compete on Google, Bing, Yahoo, DuckDuckGo, Brave, Ecosia, Yandex, Baidu and AI answers (ChatGPT, Perplexity, Gemini, Copilot) — keyword intent, title/meta, E-E-A-T, internal linking, image SEO, Core Web Vitals, mobile, per-engine submission/verification table (Search Console, Bing Webmaster incl. Yahoo/DuckDuckGo/Ecosia, Yandex Webmaster, Baidu Ziyuan, IndexNow), robots.txt rules per crawler, hreflang targeting, honest backlinks, local SEO, GEO/AEO, 30-60-90 day plan, black-hat warnings. No ranking guarantees anywhere.
- New audit checks: page weight (HTML KB), render-blocking scripts in head, hreflang presence/validity, favicon sizes, structured-data type detection, thin-content word count (<300), internal/external link counts, and robots.txt blocking of major crawlers (search crawlers fail; AI-crawler blocks reported as the owner's choice).
- Reports add a Ranking readiness section (Technical / Content / Authority / AI-search) and per-engine readiness scores, in Markdown and HTML.

## 0.2.0 — unreleased
- Multi-page site audit: folder targets audit every `.html` page (cap 100) with per-page scores, one site score, duplicate title/description detection and broken internal link checks.
- New checks: title/meta length ranges, heading order, image width/height, canonical self-reference match.
- Reports that help more: every top fix explains why it matters, impact (high/medium/low) and effort (auto/manual), ending with a "Your next 3 steps" section.
- HTML report: `audit --html report.html`, self-contained, no external assets.
- Fix mode writes a `suggested-schema.json` WebSite/Organization skeleton from your existing site name and base URL — for review, never injected automatically. Alt text is never invented (stays MANUAL).
- CI: `examples/github-action.yml` to audit on push; this repo runs `npm test` on push/PR.

## 0.1.0 — unreleased
- Quick audit for URL, HTML file or site folder: 16 checks, score /100, top fixes.
- Plain-English Markdown report (`--json`, `--out` supported).
- Safe fix mode: dry-run by default, `--write` applies canonical/Open Graph/viewport/lang and generates robots.txt, sitemap.xml, llms.txt. Never overwrites, never invents content.
- Claude Code plugin with seo-quick, seo-fix, seo-schema, seo-geo skills.
- Zero dependencies, Node >= 20, tests on fixture sites.
