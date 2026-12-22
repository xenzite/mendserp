# Ranklume — SEO Audit Plugin for AI Coding Agents That Auto-Fixes Your Site

**SEO audit that fixes itself — inside any AI coding agent.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-brightgreen.svg)](https://nodejs.org)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](package.json)

Most SEO tools hand you a long report and leave the work to you. Ranklume is an open-source SEO plugin for AI coding agents — Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and Windsurf — that audits your page in seconds, then safely applies the deterministic fixes itself: canonical, Open Graph, viewport, `robots.txt`, `sitemap.xml`, and an `llms.txt` generator for AI-search readiness. Every fix starts as a dry-run plan, and a re-audit proves the score moved.

Zero setup. Zero API keys. Zero dependencies. Node ≥ 20.

## Why Ranklume

- **Audit → auto-fix → verify.** Not another report-only SEO checker: Ranklume applies the safe fixes and re-audits to prove they worked.
- **Works with any AI agent.** One toolkit for Claude Code, Codex, Cursor, Gemini CLI, Copilot and Windsurf — or no AI at all, as a plain CLI.
- **GEO / AEO ready.** Checks AI-search readiness (`llms.txt`, crawler access in `robots.txt`, Schema.org structured data, answer-ready headings) alongside classic SEO, so AI assistants can find and cite your pages.
- **Safe by default.** Dry-run first, diff shown for approval, never auto-merged, never overwrites your existing files.
- **Honest by design.** It never invents meta descriptions, ratings or reviews, and it never promises rankings — items that need real content are marked `MANUAL`.
- **Plain-language reports.** English + Bangla, so a site owner who has never heard of SEO still knows exactly what to do next.

## Quick start

```bash
git clone https://github.com/xenzite/ranklume
cd ranklume

# Audit a live page, a file, or a site folder
node scripts/audit.mjs https://example.com
node scripts/audit.mjs ./my-site

# See the fix plan (writes nothing)
node scripts/fix.mjs ./my-site --base https://example.com

# Apply it
node scripts/fix.mjs ./my-site --base https://example.com --write
```

## Install in your AI tool

Each tool gets its native instruction file (`AGENTS.md`, `GEMINI.md`, `.cursor/rules/`, `.github/muse-instructions.md`, `.windsurf/rules/`, plus the Claude Code plugin in `.claude-plugin/`), all pointing at the same skills: `seo-quick`, `seo-fix`, `seo-schema`, `seo-geo`. See **[docs/INSTALL.md](docs/INSTALL.md)** for per-tool setup, then just ask your agent: *"Run an SEO audit on my site and fix what's safe."*

## Features

| Area | What Ranklume does |
| --- | --- |
| SEO audit | 16 checks scored out of 100, top fixes first: title, meta description, canonical, viewport, `lang`, Open Graph, Twitter card, single H1, image alt text, favicon, indexability, HTTPS |
| Auto-fix | Deterministic fixes applied for you: viewport, canonical, Open Graph/Twitter tags from your existing title and description, `lang` — dry-run plan first, `--write` to apply |
| `robots.txt` / `sitemap.xml` | Generates both when missing; never overwrites existing ones |
| `llms.txt` generator | Creates an `llms.txt` so AI assistants can discover and cite your content |
| GEO / AEO optimization | AI-search readiness checks: `llms.txt`, AI crawler access, structured data, answer-ready structure |
| Schema.org | Validates JSON-LD structured data; the `seo-schema` skill guides adding it honestly |
| Reports | Plain-language English + Bangla Markdown report, or `--json` for agents and scripts |
| Safety | No API keys, no dependencies, no invented content, no ranking guarantees |

See a real generated example: [examples/demo-report.md](examples/demo-report.md).

## Report-only tools vs audit + fix + verify

| | Report-only SEO tools | Ranklume |
| --- | --- | --- |
| Output | A list of problems | Problems **and** the safe fixes, applied |
| Effort after the audit | You edit every file by hand | Dry-run plan → approve → `--write` |
| Proof | Re-run and compare manually | Built-in re-audit shows the score before/after |
| AI-search (GEO/AEO) | Often an afterthought | `llms.txt`, crawler access and schema checked by default |
| Setup | Accounts, API keys, dashboards | Clone and run — Node ≥ 20 only |

## Use cases

- **Indie makers and hobby developers** shipping a site and wanting the SEO basics done right in minutes.
- **AI-agent users** who want their Claude Code / Codex / Cursor session to fix SEO, not just describe it.
- **Small businesses and local sites** that need canonical, Open Graph, sitemap and `robots.txt` without hiring an agency.
- **Bangla-speaking site owners** who want the report in Bangla, not SEO jargon.
- **Pre-launch checks** in a script or CI step via `--json` output.

## FAQ

**Does Ranklume work with Codex, Cursor and Gemini, or only Claude Code?**
All of them. Ranklume ships native instruction files for Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and Windsurf, plus a plain CLI that any AI (or human) can run. See [docs/INSTALL.md](docs/INSTALL.md).

**Do I need an API key?**
No. Zero API keys, zero dependencies — just Node ≥ 20.

**Does it guarantee Google ranking or AI-search citations?**
No, and be careful with any tool that promises that. Ranklume fixes the technical checklist items that search engines and AI assistants look for; rankings also depend on your content, links and competition. The score is a checklist result, not a ranking guarantee.

**What does the auto-fix actually change?**
Only deterministic, safe things: viewport, canonical, Open Graph/Twitter tags built from your existing title and description, `lang`, and generated `robots.txt` / `sitemap.xml` / `llms.txt` when missing. It never overwrites existing files and never invents content — anything needing real writing is marked `MANUAL`. Fixes are dry-run by default; nothing is written without `--write`.

**What is `llms.txt`, and why generate one?**
`llms.txt` is a plain-text file that helps AI assistants discover and cite your site's key pages — part of GEO/AEO (AI-search) readiness, alongside crawler access in `robots.txt` and Schema.org structured data.

**Is there a Bangla report?**
Yes. Every report includes a plain-language Bangla summary next to the English one.

## Safety rules

- **Dry-run by default.** Nothing is written without `--write`, and agents show the diff for approval. Never auto-merged.
- **Never invents content.** No fake meta descriptions, ratings, prices or reviews. Things that need real content are marked `MANUAL`.
- **Never overwrites** your existing `robots.txt`, `sitemap.xml` or `llms.txt`.
- A score is a checklist result, **not a ranking guarantee**. No tool can promise Google or AI-search placement.

## Develop

```bash
npm test     # node --test, fixture sites included
npm run demo # regenerate examples/demo-report.md
```

## Author

Built by **Manjorul Islam Rifat** ([@xenzite](https://github.com/xenzite)) — a hobby developer from Bangladesh who builds small tools that finish the job, not just describe it.

## License

[MIT](LICENSE)
