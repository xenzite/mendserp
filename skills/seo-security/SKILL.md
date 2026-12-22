---
name: seo-security
description: "HTTPS, mixed content, security headers and hacked-site SEO recovery. Use for 'Not secure' warnings, mixed content, or spam-page hacks."
---
# SEO-safe security basics

## When to use
Browser shows 'Not secure', HTTPS migration is planned, or strange spam pages appeared in search results for the site.

**Ask for first:** Site URL and hosting type. For a suspected hack: when it was noticed and whether the user has backups/hosting support access.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Ranklume repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <url|file|dir> --base <site-url>
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit: `https` check and canonical host consistency. Then fetch the homepage and list mixed content (http:// images/scripts on an https page) — browsers block or warn on it.
4. HTTPS migration order: certificate → force https redirects (301, one hop) → update canonicals, sitemap, internal links, schema URLs → update Search Console property and profiles. Never leave both versions indexable.
5. Add sensible headers at the host/CDN: HSTS (after https is proven), X-Content-Type-Options, Referrer-Policy, a Content-Security-Policy tested in report-only mode first so nothing breaks.
6. Hacked-site triage: check Search Console Security Issues, look for injected pages/links in the sitemap and `--crawl` results, restore from a clean backup or get host help, change passwords, update CMS/plugins, then request review.
7. Re-audit the https URL; confirm no http canonical/sitemap entries remain.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `https`, `canonical`, `canonical-match`, `sitemap`, `indexable`, `robots-crawlers`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Certificate validity, redirect chains, mixed-content inventory, security headers, CMS/plugin update state, malware/blacklist status, backup existence.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The site loads over https but canonical tags and the sitemap still point to http:// URLs.
- **Why:** Search engines keep indexing the insecure version and browsers warn on mixed content, splitting signals and trust.
- **Solution:**
  ```text
  301 redirect: http://example.com/*  ->  https://example.com/*
  Canonical + sitemap + internal links: https:// only
  ```
- **Steps:**
  1. Enable the certificate and the one-hop https redirect at the host.
  2. Regenerate canonicals/sitemap with the https base (`--base https://…`).
  3. Re-audit the https URL and submit the https sitemap in both consoles.
- **Verify:** `https` and `canonical-match` pass; no 'Not secure' warning; consoles show the https property collecting data.

## Safety
Never store or ask for passwords/keys in chat, and never 'clean' a hacked site by only deleting visible spam pages. Security protects rankings; it does not guarantee them.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
