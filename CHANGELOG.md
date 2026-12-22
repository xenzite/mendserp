# Changelog

## 0.1.0 — unreleased
- Quick audit for URL, HTML file or site folder: 16 checks, score /100, top fixes.
- English + Bangla plain-language Markdown report (`--json`, `--out` supported).
- Safe fix mode: dry-run by default, `--write` applies canonical/Open Graph/viewport/lang and generates robots.txt, sitemap.xml, llms.txt. Never overwrites, never invents content.
- Claude Code plugin with seo-quick, seo-fix, seo-schema, seo-geo skills.
- Zero dependencies, Node >= 20, tests on fixture sites.
