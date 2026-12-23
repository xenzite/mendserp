# Mendserp — instructions for AI coding agents

Mendserp is a universal SEO audit-and-fix toolkit. It works with any AI coding agent (Codex, Cursor, Gemini CLI, Copilot, Windsurf, Claude Code) and as a plain CLI. No API keys, no dependencies, Node ≥ 20.

## How to use it

1. Read the matching skill first: `skills/seo-quick/SKILL.md` (audit), `skills/seo-fix/SKILL.md` (apply fixes), `skills/seo-schema/SKILL.md` (structured data), `skills/seo-geo/SKILL.md` (AI-search readiness), `skills/seo-rank/SKILL.md` (rank higher on Google, Bing family, Yandex, Baidu and AI answers — follow `docs/RANKING-PLAYBOOK.md`).
2. Audit: `node scripts/audit.mjs <url|file|dir>` — a folder audits every page (multi-page site score); add `--base <site-url>` for canonical-match and broken-link checks, `--json` for structured output, `--out report.md` / `--html report.html` to save. For a whole live site use `--crawl` (link-following BFS: sitemap seed + internal links, status/redirect-chain/X-Robots-Tag/canonical-chain/depth/orphan evidence, deep sitemap/robots/schema validation; `--max-pages`, `--max-depth`, `--crawl-delay` to tune; robots respected, SSRF guard on — `--allow-private` only for the user's own local dev server, never for a URL someone else supplied). For SPA/JS-heavy sites add `--render` (optional; uses a system Chrome/Chromium if present, downloads nothing) to diff served HTML vs the rendered DOM — the score still grades served HTML. Present the **visual percent summary first**, before any detail: overall score, Technical/Content/Authority/AI-search and per-engine readiness as percentage bars (e.g. `Technical ███████████░░░░░░░░░ 53%`), copied from the report's Visual summary. Then explain each failed check as **Problem → Why → Solution code → Steps 1-2-3 → Verify**, using the report's copy-paste snippet and numbered steps. Then the user's next 3 steps, in plain language.
3. Fix: always dry-run first — `node scripts/fix.mjs <dir> --base <site-url>` — and show the plan. Only with the user's approval re-run with `--write`, on a branch, and show the diff. Never auto-merge.
4. Graph+Fix intelligence (v1.0): `node scripts/intel.mjs all <dir> --base <site-url> --map link-map.html` (link graph/visual map, content, images, framework fix plan), or `audit --intel` to append it to the audit report. Subcommands: `graph|content|images|fix-plan|compare you.json rival.json|search gsc.csv [--previous older.csv]`. Framework plans (`fix-plan`/`fix --framework next|astro|wordpress|shopify|hugo`) are dry-run diffs; `--write` only creates new files under `mendserp-fixes/` for review — never auto-merge them into the user's app. Guide: `docs/GRAPH-FIX.md`.
5. Re-run the audit after fixing and prove it with the trace, not the score alone: save a baseline first (`--json > baseline.json`), then `node scripts/drift.mjs baseline.json current.json` shows per-page before/after observed values and the exact change behind every fixed/regressed check. Present that proof trace when a user asks why a page improved; never claim it proves ranking causation.

## Safety rules (never break)

- Dry-run by default; nothing is written without `--write` and user approval.
- Never invent content: no fake meta descriptions, ratings, prices, or reviews. Items marked `MANUAL` need real content from the user.
- Never overwrite existing `robots.txt`, `sitemap.xml`, or `llms.txt`.
- A score is a checklist result, not a ranking guarantee. Never promise Google or AI-search placement, citations, or traffic.

Install per tool: see `docs/INSTALL.md`.
