---
name: seo-fix
description: Safely apply deterministic SEO fixes (canonical, Open Graph, viewport, lang, robots.txt, sitemap.xml, llms.txt). Use after an audit when the user wants fixes applied.
---
# SEO safe fix
1. Always dry-run first: `node ${CLAUDE_PLUGIN_ROOT}/scripts/fix.mjs <dir> --base <site-url>` and show the plan.
2. Only with the user's approval re-run with `--write`, on a branch, and show the diff. Never auto-merge.
3. Items marked MANUAL (meta description, og:image) need real content from the user — never invent them.
4. Re-run the audit to prove the score improved, and show the before/after as visual percentage bars first (e.g. `Overall ████████░░░░░░░░░░░░ 42% → █████████████░░░░░░░ 65%`). For manual items, give Problem → Why → Solution code → Steps 1-2-3 → Verify from the report.
