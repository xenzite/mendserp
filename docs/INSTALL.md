# Install Mendserp — any AI, or no AI

Mendserp needs only **Node ≥ 20**. No API keys, no dependencies, nothing to build.

```bash
git clone https://github.com/xenzite/mendserp
cd mendserp
```

Then use it with your tool of choice — every route runs the same `scripts/audit.mjs` and `scripts/fix.mjs`, guided by the same `skills/*/SKILL.md`.

## npm / npx (v1.1)

The package is `mendserp` with a `mendserp` bin entry (zero dependencies):

```bash
npx mendserp audit ./dist --base https://example.com
npx mendserp ./dist --base https://example.com   # shorthand for audit
npx mendserp fix ./dist --base https://example.com
npx mendserp mcp                                  # MCP server for AI clients
```

Until the owner publishes the npm package, use the clone route below —
every command works identically via `node bin/mendserp.mjs …`.

## MCP server (any MCP client)

Claude Code, Codex, Cursor, VS Code, Windsurf, Gemini CLI — one stdio
server, tools `audit` / `fix-plan` / `drift` / `crawl` / `intel`.
Per-client configuration: [MCP.md](MCP.md).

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

Any AI assistant that can run shell commands can use Mendserp this way: point it at this repo and ask it to follow `AGENTS.md`.

## Claude Code

Mendserp ships as a Claude Code plugin with its own marketplace (`.claude-plugin/marketplace.json`). Install it:

```bash
claude plugin marketplace add xenzite/mendserp
claude plugin install mendserp@xenzite
```

Or inside a Claude Code session: `/plugin install mendserp --marketplace xenzite/mendserp`.

Then just ask: *"Run an SEO audit on https://example.com and fix what's safe."* Skills run as `/mendserp:seo-quick`, `/mendserp:seo-fix`, etc. The plugin bundles the MCP server (`.mcp.json`). Update later with `claude plugin update mendserp@xenzite`.

## Codex

Clone the repo into (or beside) your project. Codex reads `AGENTS.md` automatically — ask it to audit or fix your site and it will use the skills and scripts.

## Cursor

Clone the repo into your project; `.cursor/rules/mendserp.mdc` tells Cursor how to use Mendserp. Ask Cursor to run an SEO audit or apply the safe fixes.

## Gemini CLI

Clone the repo into your project; Gemini CLI reads `GEMINI.md`, which points to `AGENTS.md`. Ask it to audit or fix your site.

## GitHub Copilot

Clone the repo into your project; Copilot reads `.github/muse-instructions.md`, which points to `AGENTS.md`. Ask Copilot Chat (agent mode) to audit or fix your site.

## Windsurf

Clone the repo into your project; Windsurf reads `.windsurf/rules/mendserp.md`, which points to `AGENTS.md`. Ask Cascade to audit or fix your site.

## GitHub Actions (CI)

Use the composite action (`uses: xenzite/mendserp@main`, pin a tag once
released) or copy [examples/github-action.yml](../examples/github-action.yml)
into your repository as `.github/workflows/seo-audit.yml`. Score/baseline
gate, PR summary comment, SARIF for code scanning, report artifacts.
Full reference: [GITHUB-ACTION.md](GITHUB-ACTION.md).

## Specialist agents (25)

Mendserp includes 25 specialist agents in `agents/` (technical, content,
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
- Mendserp never invents meta descriptions, ratings, prices, or reviews — those are marked `MANUAL`.
- The score is a checklist result, **not a ranking guarantee**.
