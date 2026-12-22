# Ranklume

**SEO audit that fixes itself — inside any AI coding agent.**

Most SEO tools hand you a long report and leave the work to you. Ranklume audits your page in seconds, then safely applies the deterministic fixes itself — canonical, Open Graph, viewport, `robots.txt`, `sitemap.xml`, `llms.txt` — with a dry-run plan first and a re-audit to prove the score moved.

Zero setup. Zero API keys. Zero dependencies. Node ≥ 20.

## Quick start

```bash
# Audit a live page, a file, or a site folder
node scripts/audit.mjs https://example.com
node scripts/audit.mjs ./my-site

# See the fix plan (writes nothing)
node scripts/fix.mjs ./my-site --base https://example.com

# Apply it
node scripts/fix.mjs ./my-site --base https://example.com --write
```

Works with **Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Windsurf** — or no AI at all, as a plain CLI. Each tool gets its native instruction file (`AGENTS.md`, `GEMINI.md`, `.cursor/rules/`, `.github/muse-instructions.md`, `.windsurf/rules/`, plus the Claude Code plugin in `.claude-plugin/`), all pointing at the same skills: `seo-quick`, `seo-fix`, `seo-schema`, `seo-geo`. See **[docs/INSTALL.md](docs/INSTALL.md)** for per-tool setup, then just ask your agent: *"Run an SEO audit on my site and fix what's safe."*

## What it checks

Title, meta description, canonical, viewport, `lang`, Open Graph, Twitter card, single H1, image alt text, Schema.org JSON-LD, `robots.txt`, `sitemap.xml`, `llms.txt` (AI-search readiness), favicon, indexability, and HTTPS — scored out of 100 with the top fixes first.

Reports are plain-language **English + Bangla**, so a site owner who has never heard of SEO still knows exactly what to do next. See a real generated example: [examples/demo-report.md](examples/demo-report.md).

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
