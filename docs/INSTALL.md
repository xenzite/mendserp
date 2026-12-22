# Install Ranklume — any AI, or no AI

Ranklume needs only **Node ≥ 20**. No API keys, no dependencies, nothing to build.

```bash
git clone https://github.com/xenzite/ranklume
cd ranklume
```

Then use it with your tool of choice — every route runs the same `scripts/audit.mjs` and `scripts/fix.mjs`, guided by the same `skills/*/SKILL.md`.

## Plain CLI (any AI, or a human)

```bash
node scripts/audit.mjs https://example.com        # live page
node scripts/audit.mjs ./my-site                  # site folder
node scripts/audit.mjs ./my-site --json           # structured output for an agent
node scripts/audit.mjs ./my-site --base https://example.com        # multi-page site audit (all .html pages, up to 100)
node scripts/audit.mjs ./my-site --base https://example.com --html report.html  # self-contained HTML report
node scripts/audit.mjs ./my-site --out report.md  # save the plain-English report (add --lang bn for an optional Bangla summary)

node scripts/fix.mjs ./my-site --base https://example.com          # dry-run plan, writes nothing
node scripts/fix.mjs ./my-site --base https://example.com --write  # apply safe fixes
```

Any AI assistant that can run shell commands can use Ranklume this way: point it at this repo and ask it to follow `AGENTS.md`.

## Claude Code

Ranklume ships as a Claude Code plugin (`.claude-plugin/plugin.json`, skills in `skills/`). Once it is listed in a marketplace, install it from there; until then, clone the repo and ask Claude Code to follow `AGENTS.md`, or run the CLI above. Then just ask: *"Run an SEO audit on my site and fix what's safe."*

## Codex

Clone the repo into (or beside) your project. Codex reads `AGENTS.md` automatically — ask it to audit or fix your site and it will use the skills and scripts.

## Cursor

Clone the repo into your project; `.cursor/rules/ranklume.mdc` tells Cursor how to use Ranklume. Ask Cursor to run an SEO audit or apply the safe fixes.

## Gemini CLI

Clone the repo into your project; Gemini CLI reads `GEMINI.md`, which points to `AGENTS.md`. Ask it to audit or fix your site.

## GitHub Copilot

Clone the repo into your project; Copilot reads `.github/muse-instructions.md`, which points to `AGENTS.md`. Ask Copilot Chat (agent mode) to audit or fix your site.

## Windsurf

Clone the repo into your project; Windsurf reads `.windsurf/rules/ranklume.md`, which points to `AGENTS.md`. Ask Cascade to audit or fix your site.

## GitHub Actions (CI)

Copy [examples/github-action.yml](../examples/github-action.yml) into your repository as `.github/workflows/seo-audit.yml`, set `SITE_DIR`, `BASE_URL` and `MIN_SCORE`, and every push gets an SEO audit with Markdown/HTML/JSON reports uploaded as artifacts.

## Specialist agents (25)

Ranklume includes 25 specialist agents in `agents/` (technical, content,
schema, GEO/AI-search, performance, local, e-commerce, international,
backlinks, fixer, keyword, competitor, images, video, news, app-store,
accessibility, security, analytics, conversion, internal linking, duplicate
content, redirects, mobile, crawl/indexing).

Claude Code, per project:

```bash
mkdir -p .claude/agents
cp agents/seo-*.md .claude/agents/
```

Or for all your projects: `cp agents/seo-*.md ~/.claude/agents/`. Verify with
`/agents` in Claude Code, then ask e.g. *"Use the seo-geo agent on my site"*.
Other AIs: reference an agent file in your prompt, e.g. *"Follow
agents/seo-technical.md and audit https://example.com"*. Full index:
[agents/README.md](../agents/README.md).

## Ranking on every engine

After installing, ask your agent to use the `seo-rank` skill, or read
[docs/RANKING-PLAYBOOK.md](RANKING-PLAYBOOK.md) yourself: per-engine
submission (Google Search Console, Bing Webmaster for Bing/Yahoo/
DuckDuckGo/Ecosia, Yandex Webmaster, Baidu Ziyuan, IndexNow), robots.txt
crawler choices, and a 30-60-90 day plan. The audit report shows
per-engine readiness scores. No tool can guarantee a top position.

## Safety, everywhere

- Fixes are **dry-run by default**; `--write` only after you approve the plan. Agents are instructed never to auto-merge.
- Ranklume never invents meta descriptions, ratings, prices, or reviews — those are marked `MANUAL`.
- The score is a checklist result, **not a ranking guarantee**.
