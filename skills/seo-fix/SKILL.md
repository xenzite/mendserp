---
name: seo-fix
description: Safely apply deterministic SEO fixes (canonical, Open Graph, viewport, lang, robots.txt, sitemap.xml, llms.txt). Use after an audit when the user wants fixes applied.
---
# SEO safe fix
1. Always dry-run first: `node ${CLAUDE_PLUGIN_ROOT}/scripts/fix.mjs <dir> --base <site-url>` and show the plan.
2. Fixes are classified by reversibility and blast radius, not confidence: `[safe]` = reversible metadata, `[staged]` = canonical/og:url/robots/sitemap/llms/schema/framework/redirect files needing human approval (a wrong canonical is only technically reversible — nobody notices in time). `--safe-only --write` applies only `[safe]` fixes. Only with the user's approval of the staged diff re-run with plain `--write`, on a branch, and show the diff. Never auto-merge; approval is a decision, not a rubber stamp.
3. Items marked MANUAL (meta description, og:image) need real content from the user — never invent them.
4. Re-run the audit to prove the score improved, and show the before/after as visual percentage bars first (e.g. `Overall ████████░░░░░░░░░░░░ 42% → █████████████░░░░░░░ 65%`). For manual items, give Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify from the report.
5. Framework sites (v1.0): `node ${CLAUDE_PLUGIN_ROOT}/scripts/fix.mjs <dir> --base <site-url> --framework next|astro|wordpress|shopify|hugo [--redirects pairs.csv]` adds a dry-run plan of suggested files under `mendserp-fixes/` (Next Metadata, Astro props, WordPress Yoast/Rank Math field map, Shopify Liquid, Hugo front matter, redirect maps, internal-link suggestions, schema skeleton). `--write` creates only new files for review — never auto-merge them into the app. Image width/height are measured from local files and applied deterministically.
