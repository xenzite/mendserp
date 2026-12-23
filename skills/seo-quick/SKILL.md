---
name: seo-quick
description: Fast SEO audit of a URL, HTML file or site folder. Use when the user asks for an SEO check, score, or why a page is not ranking.
---
# SEO quick audit
Run `node ${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs <url|file|dir>` (add `--json` for structured output, `--out report.md` to save).
Present the **visual percent summary first**, before any detail: overall score, Technical/Content/Authority/AI-search and per-engine readiness as percentage bars (e.g. `Technical ███████████░░░░░░░░░ 53%`), copied from the report's Visual summary. Then explain each failed check as **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**, using the report's copy-paste snippet and numbered steps.
Never promise rankings or traffic; the score is a checklist result.
