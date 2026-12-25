# Mendserp Phase C (v2.3.0) — first batch of 100 new functions

Owner asked for 100 more functions. The full categorized roadmap (exactly
100, each with data source, free/premium suggestion, effort and batch) is
maintained with the project plan; this release implements **batch 1: 22 new
real-evidence page checks** in the core audit, free for everyone.

Every failed check carries Problem → Why → Exact Solution → A-to-Z steps →
Code example → Verify, like all Mendserp findings. Checks that do not apply
to a page (no iframes, no buttons, no images, no external origins…) are
skipped instead of counted as passes, so scores never inflate by absence.

| Check | What it verifies |
|---|---|
| `meta-charset` | `<meta charset="utf-8">` declared (Bangla/non-English text safety) |
| `theme-color` | Mobile browser chrome brand colour |
| `web-manifest` | Web app manifest linked (installable) |
| `og-image-absolute` | og:image is a full https URL (when present) |
| `twitter-image` | twitter:image present for X/Twitter shares |
| `canonical-absolute` | Canonical is absolute, not relative (when present) |
| `empty-headings` | No empty h1–h6 elements |
| `noopener-links` | `target="_blank"` links carry `rel="noopener"` |
| `descriptive-anchors` | No "click here" / "read more" vague anchors |
| `empty-links` | Every link has text or an aria-label |
| `duplicate-ids` | id attributes unique per page |
| `iframe-title` | Every iframe has a title (when iframes exist) |
| `button-name` | Icon-only buttons have an accessible name |
| `skip-link` | Skip-to-content link for keyboard users |
| `image-lazy-loading` | Below-the-fold images lazy-loaded (pages with >3 images) |
| `image-srcset` | Responsive srcset on at least half the images |
| `modern-image-format` | WebP/AVIF on at least half the images |
| `preconnect-hints` | Preconnect for external asset origins actually used |
| `font-display` | Google Fonts URLs carry `display=swap` |
| `meta-refresh` | No meta-refresh redirects (use real 301s) |
| `inline-event-handlers` | No inline `on*` handlers (strict-CSP ready) |
| `hash-only-links` | No `href="#"` placeholder links |

Remaining roadmap batches (78 functions): batch 2 quick core wins,
batch 3 deeper core, batch 4 free-API integrations (PageSpeed/CrUX with
the user's own key, Search Console/Bing own-site, Open PageRank labelled
as itself — never DA/DR, Wayback/Common Crawl, MDN Observatory), batch 5
Premium scale (monitoring, client reporting, multi-site). No invented
search volume, backlinks, traffic or authority scores at any batch.
