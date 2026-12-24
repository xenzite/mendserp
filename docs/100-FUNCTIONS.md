# Mendserp — 100-function master list

Existing v1.4 functions count toward the 100 (55). Suite v1.5 adds 45. No duplicates. Paid databases are never invented: backlink/rank/citation/traffic/revenue data comes from user imports or BYOK providers, labelled as such. API-sampled AI answers differ from consumer UI.

| # | Function | Category | Status | How |
|---|---|---|---|---|
| 1 | SEO audit score + checks | Technical | existing | `audit` |
| 2 | Safe auto-fix dry-run diff | Fix | existing | `fix` |
| 3 | Verify + proof trace | Fix | existing | `audit/fix` |
| 4 | BFS live crawler | Technical | existing | `audit --crawl` |
| 5 | Robots validation | Technical | existing | `crawl` |
| 6 | Sitemap validation | Technical | existing | `crawl` |
| 7 | Schema validation | Technical | existing | `crawl/intel` |
| 8 | Internal-link graph + map | Links | existing | `intel graph` |
| 9 | Anchor-quality analysis | Links | existing | `intel graph` |
| 10 | Orphan + depth analysis | Links | existing | `intel graph` |
| 11 | Duplicate + cannibalization | Content | existing | `intel content` |
| 12 | Readability, E-E-A-T, direct answer | Content | existing | `intel content` |
| 13 | Image depth | Media | existing | `intel images` |
| 14 | Competitor crawl compare | Competitor | existing | `intel compare` |
| 15 | GSC/Bing CSV priorities | Analytics | existing | `intel search` |
| 16 | Keyword + content suggestions | Keywords | existing | `intel keywords` |
| 17 | Framework fix plans | Fix | existing | `intel fix-plan` |
| 18 | Migration + redirect mapping | Technical | existing | `intel migration` |
| 19 | 404/410 monitor | Technical | existing | `intel not-found` |
| 20 | Accessibility depth | Technical | existing | `intel a11y` |
| 21 | Security headers/config | Technical | existing | `intel security` |
| 22 | Local + ecommerce depth | Vertical | existing | `intel local/ecommerce` |
| 23 | llms.txt generate + validate | AEO/GEO | existing | `intel llms` |
| 24 | Server-log analyser | Analytics | existing | `intel logs` |
| 25 | AI bot analytics | AEO/GEO | existing | `intel ai-bots` |
| 26 | AI citability score | AEO/GEO | existing | `intel citability` |
| 27 | CWV lab + optional PSI | Performance | existing | `intel cwv` |
| 28 | Custom extraction | Technical | existing | `intel extract` |
| 29 | Monitoring alerts + plan | Workflow | existing | `intel monitor` |
| 30 | Drift, CI gate, SARIF, PR comment | Workflow | existing | `audit/drift/action` |
| 31 | MCP server | Workflow | existing | `mcp` |
| 32 | GitHub Action | Workflow | existing | `action.yml` |
| 33 | Config, custom checks, plugins | Workflow | existing | `config/plugins` |
| 34 | Client/white-label report | Reporting | existing | `intel client-report` |
| 35 | i18n report summaries | Reporting | existing | `--lang` |
| 36 | IndexNow submission | Indexing | existing | `indexnow` |
| 37 | Rendered-vs-served diff | Technical | existing | `audit --render` |
| 38 | AI prompt spot-check (BYOK) | AEO/GEO | existing-byok | `intel prompts` |
| 39 | Paid-data provider interfaces (BYOK) | Data | existing-byok | `intel byok` |
| 40 | Python edition | Workflow | existing | `python/mendserp.py` |
| 41 | 31 skills + 25 specialist agents | Workflow | existing | `skills/agents` |
| 42 | Proof suite + benchmark | Trust | existing | `benchmark` |
| 43 | Striking distance + decay | Analytics | existing | `intel search` |
| 44 | Internal-link suggestions | Links | existing | `intel fix-plan` |
| 45 | Schema generation | Technical | existing | `intel fix-plan` |
| 46 | Redirect files (5 formats) | Technical | existing | `intel migration` |
| 47 | Canonical + hreflang checks | Technical | existing | `audit` |
| 48 | Duplicate title/description | Content | existing | `audit` |
| 49 | Broken internal links | Technical | existing | `audit` |
| 50 | JS-shell detection | Technical | existing | `audit` |
| 51 | Per-engine readiness | Reporting | existing | `audit` |
| 52 | Problem→Why→Exact Solution→A-to-Z beginner steps→Code example→Verify | Fix | existing | `all reports` |
| 53 | MD/HTML/CSV/JSON reports | Reporting | existing | `all commands` |
| 54 | SSRF guard + polite crawl | Trust | existing | `crawl` |
| 55 | Suppressions + weight overrides | Workflow | existing | `config` |
| 56 | Template-level issue grouping | Technical | new | `intel templates` |
| 57 | Audit history + trend | Reporting | new | `intel history` |
| 58 | Local dashboard (static HTML) | Reporting | new | `intel dashboard` |
| 59 | Backlink import analyser | Links | new-import | `intel backlinks` |
| 60 | Backlink new/lost compare | Links | new-import | `intel backlinks --previous` |
| 61 | Link gap from competitor imports | Links | new-import | `intel backlinks --competitor` |
| 62 | Anchor distribution + risk signals | Links | new-import | `intel backlinks` |
| 63 | Rank import tracker | Rank | new-import | `intel ranks` |
| 64 | Rank visibility + movement | Rank | new-import | `intel ranks` |
| 65 | SERP-feature import analysis | Rank | new-import | `intel ranks` |
| 66 | Local rank-grid import | Local | new-import | `intel ranks` |
| 67 | Keyword clustering | Keywords | new | `intel clusters` |
| 68 | SERP-overlap clustering (import) | Keywords | new-import | `intel clusters --serp` |
| 69 | Content brief generator | Content | new | `intel brief` |
| 70 | Topical map + cluster gaps | Content | new | `intel topical-map` |
| 71 | Content refresh queue | Content | new | `intel suite` |
| 72 | Competitor content gap | Competitor | new | `intel content-gap` |
| 73 | Entity + brand consistency | AEO/GEO | new | `intel suite` |
| 74 | Citation import share-of-voice | AEO/GEO | new-import | `intel citations` |
| 75 | AI mention sentiment (import) | AEO/GEO | new-import | `intel citations` |
| 76 | Prompt library generator | AEO/GEO | new | `intel prompt-library` |
| 77 | Answer extractability depth | AEO/GEO | new | `intel suite` |
| 78 | Brand fact sheet + llms-full | AEO/GEO | new | `intel generate` |
| 79 | GA4/analytics CSV import | Analytics | new-import | `intel analytics` |
| 80 | Content ROI from supplied revenue | Analytics | new-import | `intel analytics` |
| 81 | Review import analyser | Local | new-import | `intel reviews` |
| 82 | NAP consistency checker | Local | new | `intel suite` |
| 83 | Product feed validator | Ecommerce | new-import | `intel feed` |
| 84 | Merchant listing consistency | Ecommerce | new | `intel suite` |
| 85 | Video sitemap generator | Media | new | `intel generate` |
| 86 | Image sitemap generator | Media | new | `intel generate` |
| 87 | News sitemap generator | Media | new | `intel generate` |
| 88 | Breadcrumb schema generator | Technical | new | `intel generate` |
| 89 | FAQ schema from existing Q/A | Technical | new | `intel generate` |
| 90 | Robots.txt generator + tester | Technical | new | `intel generate/robots-test` |
| 91 | Sitemap generator + index splitter | Technical | new | `intel generate` |
| 92 | Hreflang generator + matrix | Technical | new | `intel generate` |
| 93 | SERP snippet preview + pixel width | Content | new | `intel suite` |
| 94 | Social preview audit | Content | new | `intel suite` |
| 95 | Manifest + favicon audit | Technical | new | `intel suite` |
| 96 | Resource/font/asset audit | Performance | new | `intel suite` |
| 97 | Mixed-content audit | Technical | new | `intel suite` |
| 98 | URL parameter/faceted audit | Technical | new | `intel suite` |
| 99 | Pagination audit | Technical | new | `intel suite` |
| 100 | Roadmap + task-board generator | Workflow | new | `intel roadmap` |

## Honest limits

- No proprietary backlink index, keyword volume database, prompt-volume index, clickstream traffic or industry benchmark is claimed.
- Import analyzers only analyse files you supply. BYOK runners use your keys, dry-run by default.
- A score is a checklist result, not a ranking/citation/traffic guarantee.


## Phase A additions (v2.1.0, beyond the 100)

| # | Function | Category | Status | How |
|---|---|---|---|---|
| 101 | Full Security category + grade (headers/TLS/cookies/mixed/SPF-DKIM-DMARC/DNS) | Security | new | auto audit |
| 102 | Exposed-file probe (consent-only) | Security | new | `--security-consent` |
| 103 | Competitor comparison + beat-them fix list | Competitor | new | `compare` / `--compare` |
| 104 | SEO Priority Score + Quick Wins (10-min) | Fix | new | auto report |
| 105 | Template-level issue grouping | Reporting | new | auto report / CSV |
| 106 | PDF export (zero-dependency) | Reporting | new | `--pdf` |
| 107 | Stable JSON schema v2 | API | new | `schemaV2` |
| 108 | Server/API mode | API | new | `serve` POST /v2/audits |

## Phase B additions (v2.2.0, beyond the 100)

| # | Function | Category | Status | How |
|---|---|---|---|---|
| 109 | Platform-specific fix guides (WP/Shopify/Next/HTML) | Fix | new | auto audit |
| 110 | Trust page checker | Trust | new | auto audit |
| 111 | WhatsApp/checkout friction | Ecommerce | new | auto audit |
| 112 | Freshness + dead-reference detector | Content | new | auto audit |
| 113 | Brand fact consistency | Entity | new | auto audit |
| 114 | Payment/product schema alignment | Ecommerce | new | auto audit |
| 115 | GEO/AI citation readiness preview | AI-search | new | auto audit |
| 116 | Business owner view | Reporting | new | auto report |
| 117 | Before/after share card (SVG/HTML) | Reporting | new | `phase-b share-card` |
| 118 | Watchlist alerts (SSL/robots/downtime) | Monitoring | new | `phase-b watch` |
| 119 | Offline report vault | Workflow | new | `phase-b vault-save/list` |
| 120 | Search Intent Detector | Content | new | auto audit |
| 121 | Content Cannibalization Detector | Content | new | auto audit |
| 122 | Website Change Detector (snapshot diff) | Monitoring | new | `phase-b snapshot/diff` |
| 123 | Broken Image Detector | Media | new | auto audit |
| 124 | JS Dependency Analyzer | Performance | new | auto audit |
| 125 | Domain Trust Checker (signals, not DA/DR) | Trust | new | auto audit |
| 126 | Privacy Leak Detector | Privacy | new | auto audit |
| 127 | Page Experience Analyzer | Performance | new | auto audit |
| 128 | SEO Impact Estimator (qualitative) | Reporting | new | auto audit |
| 129 | Client Workspace (premium model) | Workflow | premium-local | `mendserp/phase-b` |
| 130 | SEO Task Management (premium model) | Workflow | premium-local | `phase-b tasks` |
| 131 | White-label Client Portal (premium model) | Workflow | premium-local | `phase-b portal` |
| 132 | Automated Monthly Comparison (premium model) | Workflow | premium-local | `phase-b monthly` |
