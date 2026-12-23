# Architecture

How Mendserp is put together, for contributors and for agents that need to
explain what a score does and does not mean. The design goal is small and
auditable: zero dependencies, no API keys, deterministic checks, and fixes
that never invent content.

## Shape of the repo

```text
scripts/
  audit.mjs        CLI: pick target mode, run audit, print/save report
  fix.mjs          CLI: dry-run plan / --write deterministic fixes
  drift.mjs        CLI: compare baseline vs current audit JSON (exit 1 on regression)
  indexnow.mjs     CLI: ping changed URLs to IndexNow (dry-run by default)
  benchmark.mjs    CLI: timing harness for the audit engine
  intel.mjs       CLI: v1.0 Graph+Fix (graph/content/images/compare/search/fix-plan)
  lib/intel.mjs    pure analyzers: link graph, content, images, compare, GSC/Bing, framework plans
  lib/load-pages.mjs  folder -> normalized pages + local image facts (shared loader)
  lib/seo.mjs      the engine: parsing, checks, solutions, reports, SSRF guard + safeFetch
  lib/crawl.mjs    BFS crawler: robots/sitemap/schema deep validation, crawl issues
python/
  mendserp.py      Python edition (stdlib only): core audit checks
skills/
  <name>/SKILL.md  31 agent skills: when to use, workflow, safety
docs/              install, commands, troubleshooting, ranking playbook
test/              node --test suite with fixture sites
.claude-plugin/    plugin manifest for Claude Code
.cursor/ .windsurf/ .github/  rule/instruction files for other agents
AGENTS.md GEMINI.md           agent entry points
```

There is no build step and no `node_modules`. Node 20+ runs the `.mjs` files
directly; the Python edition needs only the standard library.

## Data flow

```text
target (URL | file | folder)
        │
        ▼
loadTarget / auditSite / auditRemoteSite     (scripts/lib/seo.mjs)
        │   HTML per page + robots.txt + sitemap.xml + llms.txt
        ▼
parseHtml(html)                              regex-based extraction
        │   title, meta, canonical, headings, images, links, JSON-LD, …
        ▼
auditHtml(...)                               weighted checks per page
        │   each check: id, weight, pass/fail, detail, fix hint
        ▼
attachSolutions(checks)                      Problem/Why/Solution/Steps/Verify
        │
        ▼
score + readiness groups + per-engine readiness
        │
        ▼
renderReport (Markdown) / renderHtmlReport / renderCsvReport / JSON
compareReports + renderDrift power scripts/drift.mjs baseline diffs
```

Three target modes share the same per-page engine:

- **Single page** (URL or file): fetch/read the HTML, plus the origin's or
  folder's `robots.txt`, `sitemap.xml`, `llms.txt`.
- **Folder** (`auditSite`): walk for `.html` files (skipping dot-directories
  and `node_modules`), audit up to 100 pages, then add site-wide checks:
  duplicate titles, duplicate descriptions, broken internal links resolved
  against the real file set.
- **Live crawl** (`crawlSite`, `scripts/lib/crawl.mjs`): parse robots.txt,
  seed from sitemaps (index recursion) + the start URL, then BFS-follow
  internal links level by level (concurrency + per-host rate limit).
  Every request goes through `safeFetch` in `seo.mjs`: SSRF guard on the
  first URL and every redirect hop, timeout/size caps, manual redirects
  with chain/loop evidence. Per-URL records (status, X-Robots-Tag,
  canonical chain, compression, depth, inlinks, orphan) plus deep
  sitemap/robots/schema validation become crawl issues and site checks in
  the same result shape as folder audits, so all report formats work.
  (`auditRemoteSite`, the pre-0.9 sitemap-only fetch, remains exported for
  compatibility and also routes through the SSRF guard.)

## Graph+Fix intelligence (v1.0)

`scripts/lib/intel.mjs` holds pure, dependency-free analyzers that take
normalized pages (`extractPage`: anchors with text, images, headings,
paragraphs, author/date, JSON-LD) and return one shared shape —
`{kind, health, summary, tables, issues}` — so a single renderer serves
Markdown/HTML/JSON/CSV with the visual percent summary and
Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify + proof on every issue.
`scripts/intel.mjs` is the CLI; `audit --intel` appends the same sections
to the audit report without changing the score; `fix --framework` reuses
the framework planner. Link score is an iterative PageRank-style
computation (damping 0.85, normalized to 100). Framework plans only ever
create new files under `mendserp-fixes/` on `--write` — never merged,
never overwritten, missing copy stays MANUAL. Guide: docs/GRAPH-FIX.md.

## The check model

Every check is a small record: an `id` (`title`, `canonical-match`,
`robots-crawlers`, …), a `weight`, a pass/fail status, a human `detail`, and
a short fix hint. Page score is `passed weight / total weight × 100`,
rounded. Site score combines page scores with the site-wide checks.

Checks are deliberately limited to what can be determined from HTML and the
three site files, without a browser or an account:

- Metadata: title/description presence and length, canonical and
  canonical-match, viewport, `lang`, Open Graph, Twitter card, favicon and
  favicon sizes, indexability (`noindex`), HTTPS.
- Structure/content: single H1, heading order, word count, internal/external
  link counts, broken internal links (folder mode).
- Media: image alt text, image dimensions.
- Structured data: JSON-LD presence, parse validity, declared `@type`s;
  in crawl mode also required fields per type, deprecated types and
  rich-result eligibility.
- Site files and crawlers: robots.txt presence, search/AI crawler blocking,
  sitemap presence, llms.txt presence, hreflang code validity.
- Performance proxies: HTML page weight, render-blocking head scripts.
  These are signals, not Core Web Vitals — real LCP/CLS/INP need field data,
  and the skills say so.
- Site-wide: duplicate titles, duplicate descriptions.

What the engine cannot see — backlinks, reviews, real rankings, console
data, rendering after JavaScript, server status codes beyond fetch success —
is never guessed. Skills label those as manual/external checks.

## Readiness groups and per-engine scores

Two fixed groupings re-slice the same checks:

- **Ranking readiness:** Technical, Content, Authority, AI-search.
- **Per-engine readiness:** Google; Bing family (Bing, Yahoo, DuckDuckGo,
  Ecosia); Yandex; Baidu; AI answers (ChatGPT, Perplexity, Gemini, Copilot).

Each group score is the weighted pass rate of its member checks. They exist
so a report can say "your Technical bar is the problem" at a glance. They are
checklist slices, not measurements of any engine's actual algorithm, and
every report says a score is not a ranking guarantee.

## Solutions: Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify

`attachSolutions` enriches each failed check with:

- **Problem** — what is wrong, in the page's own terms (counts, URLs).
- **Why** — one plain sentence on the consequence.
- **Solution** — copy-paste code/text built only from facts already present
  (existing title, base URL, page path). Where a fact is missing, the
  solution says what the user must supply instead of inventing it.
- **Steps** — numbered, beginner-level: where to put it, what to change.
- **Verify** — the exact re-audit or manual check that proves the fix.
- Optionally, the equivalent `fix.mjs` dry-run/`--write` command pair when
  the fix is deterministic.

Reports render the visual percent summary first (bars for overall,
readiness, per-engine), then top fixes ordered by weight and pages affected,
then the full Problem → Solution list, then the next 3 steps. `--lang bn`
appends a Bangla summary of check names.

## The fix engine and its safety contract

`scripts/fix.mjs` is intentionally weaker than the audit. It may only:

1. Add missing head tags to the entry page from existing facts (viewport,
   canonical from `--base`, og:title/og:description copied from the page's
   own title/description, og:type, twitter:card, placeholder `lang`).
2. Create `robots.txt`, `sitemap.xml` (from `--base` + folder pages), or
   `llms.txt` **when absent** — existing files are never overwritten.
3. Write `suggested-schema.json`, a skeleton for human review; schema is
   never injected into a page automatically.

Everything else is reported as `MANUAL`. Dry-run is the default; `--write`
is explicit; the plan is printed either way. These rules are mirrored in
`AGENTS.md` and every skill, so an agent cannot talk itself past them.

## Python edition

`python/mendserp.py` re-implements the core audit (parsing, core checks,
solutions, Markdown/JSON report) with the standard library only, for
environments without Node. It is a subset: no crawl mode, no HTML report, no
fix script, fewer checks. Scores therefore differ from the Node edition;
baselines must stay within one edition. The two implementations share check
ids and report shape so skills and docs can speak about both.

## Skills layer

Skills are plain Markdown with `name`/`description` frontmatter, one folder
per skill under `skills/`. They contain no code; they instruct whichever
agent loads them (Claude Code, Codex, Cursor, Gemini CLI, Copilot, Windsurf)
to: run the audit first, show the visual percent summary before detail,
explain findings as Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify, dry-run fixes
and wait for approval, label manual/external checks honestly, end with the
next 3 steps, and never guarantee rankings, traffic, indexing, or citations.
Topic skills (local, ecommerce, hreflang, drift, …) add their own checks,
worked example, and safety notes on top of that shared contract. All skill
text is original to Mendserp.

## Extending Mendserp

Adding a check:

1. Extract any new signal in `parseHtml` (keep it regex-light and total —
   malformed HTML must never throw).
2. Add the check in `auditHtml` (or as a site-wide check in `auditSite` /
   `auditRemoteSite`) with a stable id and a weight comparable to its peers.
3. Add its Problem/Why/Solution/Steps/Verify in `solutionFor`, using only
   facts from the page/context; mark content-needing fixes as manual.
4. Place it in the readiness/engine groups where it belongs.
5. Add a fixture case in `test/` and run `npm test`. If the check belongs in
   the Python core set, mirror it in `python/mendserp.py` with the same id.

Adding a skill: create `skills/<name>/SKILL.md` with frontmatter, a
when-to-use section, a workflow that starts from the audit commands, the
visual-percent-first rule, a topic-specific worked example in Problem →
Why → Solution → Steps → Verify form, and a safety section ending in the
no-guarantee rule. Keep it concise and original; name which audit checks it
uses and which parts are manual.

## Testing

`npm test` runs the Node test suite (`node --test`) against fixture sites,
covering parsing, check outcomes, site-wide duplicates/broken links, report
rendering, and fix planning. `npm run benchmark` times the engine on
synthetic pages to catch performance regressions in parsing/checks. A change
is not done until tests pass and a sample audit report has been read end to
end — deploy-green is not the same as correct output.
