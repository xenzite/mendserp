# Mendserp Suite (v1.5) — 100 functions in one tool

Full registry: [100-FUNCTIONS.md](100-FUNCTIONS.md) · `node scripts/intel.mjs functions`

```bash
node scripts/intel.mjs suite <dir> --base https://example.com
node scripts/intel.mjs templates|topical-map|clusters|roadmap <dir>
node scripts/intel.mjs brief <dir> --keyword "seo audit"
node scripts/intel.mjs content-gap <dir> --competitor-dir saved-competitor-pages
node scripts/intel.mjs generate <dir> --base https://example.com [--write]
node scripts/intel.mjs robots-test robots.txt --target https://example.com/private/
node scripts/intel.mjs backlinks links.csv [--previous-import old.csv] [--competitor-import rival.csv] [--brand Name]
node scripts/intel.mjs ranks ranks.csv
node scripts/intel.mjs citations citations.csv --brand Name --domain example.com
node scripts/intel.mjs analytics ga4.csv
node scripts/intel.mjs reviews reviews.csv
node scripts/intel.mjs feed products.csv|products.xml
node scripts/intel.mjs history audit1.json audit2.json
node scripts/intel.mjs dashboard audit1.json audit2.json --html dashboard.html
node scripts/intel.mjs prompt-library --brand Name --topic "seo tool" --competitors Rival1,Rival2
```

Every command supports `--json --out report.md --html report.html --csv report.csv`.
`intel all` and MCP `intel mode=suite|functions` include the suite.

## Honesty

Backlink, rank, citation, analytics, review and feed data are **user imports**
(export from Ahrefs/Semrush/Moz/GSC/GA4/your tracker, then analyse locally).
Mendserp has no backlink index, keyword-volume database, prompt-volume index or
traffic database and never invents those numbers. AI prompt runs are BYOK and
API-sampled; they differ from consumer ChatGPT/Gemini UI answers.
