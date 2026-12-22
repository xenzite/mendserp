---
name: seo-video
description: "Video discoverability: VideoObject schema, titles/descriptions, thumbnails, transcripts, watch-page structure. Use for YouTube embeds and self-hosted video."
---
# Video SEO

## When to use
Videos are embedded or uploaded but never appear in search/video results, or a watch page has no text around the player.

**Ask for first:** Video page URL, where the video is hosted (YouTube/Vimeo/self), and who owns the channel/files.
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
   per-engine readiness) and lead with the AI-search bar, e.g.
   `AI-search ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Audit the watch page: it needs its own title, description, H1 and indexable text — a bare player on an empty page gives search engines almost nothing.
4. Add VideoObject JSON-LD from true facts only: name, description, thumbnailUrl, uploadDate, duration, contentUrl/embedUrl. Validate it parses and matches the visible video.
5. Write the platform metadata like a search result: title with the topic phrase first, description whose first two lines answer 'what will I learn/see', chapters/timestamps for long videos.
6. Add a transcript or detailed summary on the page (accessibility + indexable text), and a custom thumbnail that is readable at small size — no clickbait the video does not deliver.
7. Performance guard: lazy-load embeds (facade/thumbnail-first) so the player does not destroy LCP; re-audit page-weight/render-blocking after adding.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Ranklume audit checks:** `title`, `meta-description`, `h1`, `schema`, `schema-types`, `page-weight`, `render-blocking`, `open-graph`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** VideoObject validity, thumbnail quality/CTR, watch time and retention, captions accuracy, chapter markers, platform search terms, embed performance cost.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** A tutorial page is only an embedded player; no heading, no text, no schema.
- **Why:** Search engines cannot tell what the video teaches, so it cannot match 'how to…' queries or earn a video rich result.
- **Solution:**
  ```json
  {"@context":"https://schema.org","@type":"VideoObject","name":"How to care for a leather wallet","description":"Cleaning and conditioning steps.","thumbnailUrl":"https://example.com/thumb.jpg","uploadDate":"2026-12-01"}
  ```
- **Steps:**
  1. Add H1 + 150–300 words summarising the steps, plus the transcript.
  2. Add VideoObject schema with the real upload date and thumbnail.
  3. Swap the raw embed for a click-to-load facade; re-audit.
- **Verify:** `schema-types` shows VideoObject; page passes weight/blocking checks; video is eligible for video results (eligibility, not a promise).

## Safety
Never fake view counts, durations, upload dates, or thumbnails that misrepresent the video. Video rich results and rankings are never guaranteed.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
