# seo-suite — Mendserp 100-function suite

Use when the user asks for backlinks, rank tracking, AI citations, analytics,
reviews, product feed, topical map, content brief, generators, dashboard,
history, roadmap, or "all SEO tool functions in one".

1. Registry: `node scripts/intel.mjs functions` (100 total; v1.4 existing count).
2. Site suite: `node scripts/intel.mjs suite <dir> --base <url>`.
3. Imports: `backlinks|ranks|citations|analytics|reviews|feed <file.csv>` —
   ask for the user's export; never invent index/volume/rank/traffic data.
4. Generators are dry-run; `--write` only creates under `mendserp-fixes/`,
   never overwrites. Present visual percent first, then
   Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify.
Guide: `docs/SUITE.md`, registry: `docs/100-FUNCTIONS.md`.
