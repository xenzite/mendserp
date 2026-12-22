# Changelog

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
