# Mendserp v2 — URL-only zero-input audit

```bash
mendserp https://example.com
mendserp https://example.com --lang bn --html report.html
mendserp https://example.com --json
mendserp https://example.com --no-auto   # single-page audit only
```

One URL, zero configuration. No files, logs or API keys.

## Pipeline
1. **Preflight** — http/https + www/non-www variants, redirect chains, TLS expiry, response headers, SSRF guard on every hop.
2. **Auto-discovery** — robots.txt, sitemap.xml (+index), llms.txt, llms-full.txt, manifest.json/site.webmanifest, .well-known/security.txt, favicon.
3. **Smart crawl** — BFS from sitemap + internal links (default `--max-pages 50 --max-depth 3`), robots respected, framework fingerprint (WordPress/Shopify/Next.js/Nuxt/Astro/Hugo/Static), rendered-vs-served diff automatically when Chrome/Chromium exists (`--no-render` to skip).
4. **Deep analyzers** — indexability matrix (robots+meta+X-Robots-Tag+canonical+sitemap, conflicts flagged; intentional utility noindex is correct), soft-404 probe, broken internal + external links, content/E-E-A-T, images, link graph (depth/orphans/PageRank-style/anchors/suggestions), schema deep + cross-page @id graph, AI crawler matrix + citability, assets, accessibility basics, security headers, local/e-commerce, keyword/content suggestions, suite.
5. **Generators** — ready robots.txt, sitemap.xml, llms.txt, llms-full.txt, breadcrumb/FAQ/Organization/WebSite schema from real page facts (dry-run content in the report; nothing written).
6. **Scoring** — overall + Technical/Content/Authority/AI-search/Performance/Accessibility/Security + per-engine readiness, roadmap + next 3 steps. Every issue: Problem → Why → Exact Solution → A-to-Z steps → Code → Verify.

## Not possible from a URL alone (import / BYOK)
Backlink profile, keyword volume & live ranks, GA4 traffic/conversion, server logs, CrUX field data, AI share-of-voice, migration mapping. The report lists each with its import/BYOK route — Mendserp never invents this data.

## MCP
Tool `auto`: required `url`; optional `maxPages` (50), `maxDepth` (3), `lang` (en/bn/…), `render` (`auto`|`never`), `timeoutMs` (30000). Output: `meta`, `scores`, `siteFiles`, `pages`, `graph`, `schemaGraph`, `issues`, `roadmap`, `excludedChecks`.

A score is a checklist result, not a ranking guarantee.
