# Marketplace submission pack (#26)

Checklists and copy for listing Mendserp on the marketplaces and
directories where AI-agent tools are discovered. **Nothing here posts
anything** — every submission is an owner action, done by hand from
the owner's accounts, after reviewing the copy. No fake reviews, no
vote manipulation, no ranking/star promises in any listing.

## One-line descriptions (pick per surface)

- **Short (≤80 chars):** SEO audit that fixes itself — inside any AI coding agent.
- **Medium:** Open-source, zero-dependency SEO audit + safe auto-fix for Claude Code, Codex, Cursor, Gemini, Copilot and Windsurf. Visual percent summary, Problem → Solution → Steps → Verify, proof trace on every change.
- **Long:** Mendserp audits every page of your site in seconds, shows a visual percent summary first, then every failed check as Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify with copy-paste snippets built from your own title, description and URL. It applies the deterministic fixes itself (canonical, Open Graph, viewport, robots.txt, sitemap.xml, llms.txt) as a dry-run diff you approve, then re-audits to prove the score moved. 32 skills, 25 specialist agents, MCP server, GitHub Action + SARIF, link-graph, log analyser, AI citability, migration/404/accessibility/security depth, community plugins and client reports. Zero setup, zero API keys, zero dependencies. A score is a checklist result, not a ranking guarantee.

## Facts block (keep identical everywhere)

| Field | Value |
| --- | --- |
| Name | Mendserp |
| Repository | https://github.com/xenzite/mendserp |
| License | MIT |
| Author | Manjorul Islam Rifat (xenzite) |
| Runtime | Node ≥ 20 (Python ≥ 3.10 core edition) |
| Dependencies | 0 |
| API keys | none required (optional BYOK features use your own keys) |
| Category | SEO / developer tools / AI agents |
| Tags | seo, seo-audit, claude-code, codex, cursor, mcp, github-action, sarif, crawler, schema, sitemap, llms-txt, geo, aeo |

## Pre-submission checklist (every surface)

- [ ] Version in `package.json`, `.claude-plugin/plugin.json`, README
      badge and CHANGELOG all match the release being listed.
- [ ] `npm test` and `python3 -m unittest discover -s python` green;
      `npm run proof` shows 0 false positives/negatives.
- [ ] README quick-start commands actually run from a fresh clone.
- [ ] No invented facts in copy: no user counts, stars, rankings,
      testimonials or "used by" claims that are not recorded and true.
- [ ] Screenshots/GIF are real output (see [DEMO.md](DEMO.md)).
- [ ] Links point at the GitHub repository (never a domain that is
      not owned/verified).

## Surfaces

### GitHub Marketplace (Action)
- [ ] `action.yml` name/description/branding present and accurate.
- [ ] Release tag created for the version (owner action).
- [ ] Marketplace listing published from the repo's Releases page
      (owner action; requires accepting the Marketplace terms).
- [ ] Dogfood workflow green on the tagged commit.

### npm
- [ ] `npm pack --dry-run` shows only the intended `files` whitelist.
- [ ] Package name availability confirmed by the owner at publish
      time (do not promise `npx mendserp` until it resolves).
- [ ] Publish with provenance/2FA from the owner's account.
- [ ] After publish: verify `npx mendserp --version` from a clean
      machine, then update README install copy.

### Claude Code / agent plugin directories
- [ ] `.claude-plugin/plugin.json` valid, skills in `skills/` load.
- [ ] `AGENTS.md`, Cursor/Windsurf/Copilot/Gemini instruction files
      current with the release's commands.
- [ ] Submit per each directory's own process (owner action).

### MCP registries
- [ ] `node scripts/mcp.mjs` handshake + `tools/list` verified.
- [ ] Server description lists tools honestly (fix-plan is dry-run
      only over MCP; applying fixes is a human-approved CLI step).
- [ ] Submit per registry process (owner action).

### Product Hunt / launch posts
- [ ] Gallery images are real screenshots; first comment tells the
      honest story (hobby-built, open source, what it does not do).
- [ ] No vote asks, no ranking/star promises.
- [ ] Launch timing and posting are owner decisions.

### SEO/tool directories (free listings)
- [ ] Free tier only unless the owner decides otherwise; listing copy
      from the facts block above, unchanged.
- [ ] Record where it was submitted and the review status, so
      duplicates are not created on the next release.
