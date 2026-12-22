---
name: seo-quick
description: Fast SEO audit of a URL, HTML file or site folder. Use when the user asks for an SEO check, score, or why a page is not ranking.
---
# SEO quick audit
Run `node ${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs <url|file|dir>` (add `--json` for structured output, `--out report.md` to save).
Explain the score and top fixes in plain language. Offer the Bangla summary when the user prefers Bangla.
Never promise rankings or traffic; the score is a checklist result.
