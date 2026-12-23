# Troubleshooting

Start here when a command errors, a score looks wrong, or a fix did not do
what you expected. Each entry is **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**,
the same shape as the audit report.

General first aid, before anything below:

```bash
node --version          # must be 20 or newer
pwd                     # run commands from the Mendserp folder, or use full paths
node scripts/audit.mjs  # prints usage and exits 2 — that is expected with no target
```

## `node: command not found` or a syntax error on startup

- **Why:** Node is missing or older than 20; Mendserp uses modern JavaScript
  (ES modules, top-level `await`, built-in `fetch`).
- **Solution:** Install Node 20+ from nodejs.org, or use the Python edition
  for audits: `python3 python/mendserp.py <url|file|dir>`.
- **Verify:** `node --version` prints `v20.x` or higher, then the audit runs.

## `ENOENT` / "no such file or directory"

- **Why:** The target path does not exist from where you ran the command —
  usually a relative path (`./dist`) used from the wrong folder.
- **Steps:** 1. `ls` the path you passed. 2. Point at the *built* output
  folder (the one containing `index.html`), not the source folder.
  3. Quote paths containing spaces: `node scripts/audit.mjs "./my site"`.
- **Verify:** The audit prints a score instead of an error.

## Crawl mode fails or audits only one page

- **Problem:** `node scripts/audit.mjs https://example.com --crawl` errors
  with "Could not fetch any page", or the page count is far below the site's
  real size.
- **Why:** The crawler seeds from sitemaps and follows internal links, but
  stops at `--max-pages` (default 100) and `--max-depth` (default 5), and
  respects robots.txt — blocked sections are reported, not fetched. A
  localhost/private URL is refused by the SSRF guard on purpose.
- **Steps:** 1. Raise the cap: `--crawl --max-pages 500`. 2. Check the crawl
  section for robots-blocked or error URLs. 3. If the host is slow or
  rate-limiting, lower `--concurrency` (try `2`) and raise `--crawl-delay`.
  4. For your OWN local dev server only, add `--allow-private`; for a local
  build folder, audit the folder instead — no network involved.
- **Verify:** The crawl summary shows a realistic crawled count and says
  when the `--max-pages` cap truncated the crawl.

## The score is low but the site "looks fine"

- **Why:** The score is a weighted checklist of things search engines parse —
  titles, meta descriptions, canonical, schema, alt text, robots/sitemap/
  llms.txt, heading order, word count, links, and more. A beautiful page can
  still miss most of them. It is not a ranking prediction in either
  direction.
- **Steps:** 1. Read the visual summary to see which area (Technical /
  Content / Authority / AI-search) drags the score. 2. Fix blockers first:
  `robots-crawlers`, `indexable`, `canonical`. 3. Work the Top fixes list —
  it is ordered by weight and pages affected.
- **Verify:** Re-run the same command after deploying; compare bars, not
  just the total.

## A check fails even though I fixed it

- **Why:** Usually one of: you audited the old build/live page before
  deploying; a CDN or platform cache still serves the old HTML; the fix went
  into a template that this page does not use; or you audited a different
  URL variant (www vs non-www, trailing slash).
- **Steps:** 1. View the page source of the exact audited URL and search for
  your change. 2. Purge cache / wait for deploy to finish. 3. Re-audit the
  identical target and flags.
- **Verify:** The check flips to pass on the same command that failed before.

## `canonical-match` fails on a local folder audit

- **Why:** Without `--base`, Mendserp cannot know the production URL a local
  file will live at, so canonicals pointing at the real domain look
  "mismatched" or the check is skipped.
- **Solution:** Add the production base:
  `node scripts/audit.mjs ./dist --base https://example.com`.
- **Verify:** Canonicals that point at their own production URL pass.

## Fix dry-run says "Nothing to fix" but the audit still fails checks

- **Why:** `fix.mjs` only applies deterministic fixes (missing head tags on
  the entry page, creating missing robots.txt / sitemap.xml / llms.txt, a
  schema skeleton file). Everything needing real content — meta descriptions,
  `og:image`, alt text, schema facts, unblocking a crawler in an existing
  robots.txt — is `MANUAL` by design. Mendserp never invents content and
  never overwrites existing robots/sitemap/llms files.
- **Steps:** 1. Read the `MANUAL` lines in the fix output. 2. Follow each
  failed check's Problem → Solution steps in the audit report.
  3. For template-level issues, fix the template, not one generated page.
- **Verify:** Re-audit; the manual checks pass once your content is in.

## Fix only changed `index.html`, not my other pages

- **Why:** By design. For a folder target, head-tag fixes apply to the entry
  page (`index.html`) so a dry-run stays reviewable; site files
  (robots.txt, sitemap.xml, llms.txt) are created at the folder root.
- **Solution:** Copy the added tags into your shared layout/template so every
  page gets them, with per-page values (canonical, og:title) generated from
  each page's own data — never paste the homepage canonical onto other pages.
- **Verify:** Folder audit shows the checks passing across pages, not only
  the homepage.

## `lang="en"` was added but my site is not English

- **Why:** The fix script adds a placeholder language only when `<html>` has
  none; it cannot know your language.
- **Solution:** Edit it to the real code (`bn`, `es`, `ar`, …) in your
  template, and add hreflang if you have language versions (`seo-hreflang`
  skill).
- **Verify:** Audit `lang` check passes and shows the correct code.

## Sitemap was not created by the fix script

- **Why:** Sitemap generation needs `--base` to build absolute URLs, and an
  existing `sitemap.xml` is never overwritten.
- **Steps:** 1. Re-run the dry-run with `--base https://example.com`.
  2. If a stale sitemap exists, review and replace it yourself — check it
  lists only canonical, indexable URLs (see `seo-sitemap`).
- **Verify:** `/sitemap.xml` loads and a `--crawl` audit fetches its pages.

## Robots.txt exists but blocks Googlebot/Bingbot

- **Why:** The audit flags it as `robots-crawlers`, but the fix script will
  not rewrite an existing robots.txt — unblocking is a deliberate human edit,
  because some blocks protect admin or staging areas.
- **Steps:** 1. Open the deployed `robots.txt`. 2. Remove `Disallow: /` for
  search crawlers, keeping deliberate private-path blocks. 3. Decide AI
  crawlers separately (see `seo-ai-citation`). 4. Deploy and re-audit the
  live URL.
- **Verify:** `robots-crawlers` passes; Search Console stops reporting
  "Blocked by robots.txt" for key pages.

## Report language / `--lang bn` looks partial

- **Why:** `--lang bn` adds a Bangla summary of check names; the detailed
  Problem → Solution steps remain in English so code snippets and commands
  stay copy-paste exact.
- **Verify:** The report ends with the Bangla summary section; scores and
  bars are identical to the English run.

## Python edition gives a different score than Node

- **Why:** The Python edition runs the core check set; the Node edition adds
  more checks (for example heading order, image dimensions, page weight,
  render-blocking, hreflang, duplicates, broken links) and crawl/HTML modes.
  Different check sets mean different totals.
- **Solution:** Compare like with like — pick one edition per baseline, and
  prefer Node where available.
- **Verify:** Same edition + same target + same flags gives a stable score
  between runs.

## Live audit is slow or the host blocks it

- **Why:** Crawl mode fetches up to 100 pages; some hosts rate-limit or block
  unfamiliar clients.
- **Steps:** 1. Lower `--concurrency` to `2`–`4`. 2. Audit the local build
  folder instead for template checks. 3. Audit single key URLs rather than
  the whole sitemap.
- **Verify:** The crawl completes; page count matches the sitemap sample.

## Score went down after adding pages

- **Why:** Site score averages page scores and adds site-wide checks. New
  pages with missing meta/schema, or duplicate titles/descriptions across the
  set, pull the average down even if old pages improved. Hitting the
  100-page cap also changes which pages are sampled.
- **Steps:** 1. Read the per-page table to find the weak new pages.
  2. Check `duplicate-titles` / `duplicate-descriptions`.
  3. Compare baselines with the same target and flags (`seo-drift` skill).
- **Verify:** New pages score near the site average; duplicates resolved.

## Still stuck?

Open an issue with: your OS, `node --version`, the exact command, the target
type (URL/file/folder — no passwords or private URLs), and the full error or
the relevant report section. Never paste API keys, tokens, or credentials
into an issue; Mendserp needs none of them.
