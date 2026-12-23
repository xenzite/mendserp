---
name: seo-images
description: "Image search and page-weight image fixes: alt text, dimensions, formats, lazy loading, filenames and image sitemaps. Use when images are heavy, unlabelled, or missing from image search."
---
# Image SEO

## When to use
Pages load slowly because of photos, images have no alt text, or the user wants products/photos found in Google Images.

**Ask for first:** Page URL or folder, and what the images actually show (the user or the page context must supply this — alt text is never guessed from a filename alone).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <url|file|dir> --base <site-url>
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Content bar, e.g.
   `Content ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit and note `image-alt` and `image-dimensions` counts per page; audit the folder to find which templates generate unlabelled images.
4. Write alt text that describes the image for someone who cannot see it, in the page's language, under ~125 characters. Decorative images get `alt=""` on purpose, not a missing attribute.
5. Add `width`/`height` (or aspect-ratio) so the browser reserves space and the page does not jump while loading.
6. Shrink the files: resize to the largest displayed size, prefer WebP/AVIF with a fallback, compress; lazy-load below-the-fold images (`loading="lazy"`) but never the hero/LCP image.
7. Rename new uploads descriptively (`leather-wallet-brown.jpg`, not `IMG_2041.jpg`); for image-heavy shops consider image entries in the sitemap. Re-audit to confirm counts reach zero.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `image-alt`, `image-dimensions`, `page-weight`, `open-graph` (og:image presence).
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Actual file sizes and formats, responsive `srcset`/`sizes`, CDN resizing, EXIF/location data in uploads, image sitemap coverage, visual quality after compression.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** 12 of 14 product images have no alt and no width/height; each file is a 4 MB phone photo shown at 400px wide.
- **Why:** Screen readers and image search get no description, the layout shifts as images load, and mobile visitors download ~50 MB.
- **Solution:**
  ```html
  <img src="leather-wallet-brown.webp" alt="Brown full-grain leather wallet, front view" width="800" height="800" loading="lazy">
  ```
- **Steps:**
  1. Resize/compress copies to display size (keep originals backed up).
  2. Add truthful alt text and dimensions in the template or CMS media fields.
  3. Lazy-load everything below the first screen; keep the hero image eager.
- **Verify:** Re-audit shows `0/N images missing alt` and dimensions; spot-check the page on a phone for jumping layout and blurry images.

## Safety
Alt text must describe the real image — no keyword stuffing, no invented details. Compress copies, never destroy the user's only originals.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**

**v1.0:** `node scripts/intel.mjs images <dir>` — format/WebP-AVIF, size, oversized, lazy, srcset, LCP preload, dimensions measured from local files (`fix.mjs` applies width/height).
