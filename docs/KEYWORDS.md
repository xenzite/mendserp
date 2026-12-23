# Content + keyword suggestions (v1.4)

Mendserp already tells you what is **wrong** with a page. This answers the
next question owners actually ask: *"According to my website, which content
should I work on, and which keywords should I target?"*

```bash
node scripts/intel.mjs keywords ./dist
node scripts/intel.mjs keywords ./dist --search gsc-queries.csv   # your real data
node scripts/audit.mjs ./dist --keywords                          # inside the audit report
node scripts/audit.mjs ./dist --keywords --search gsc-queries.csv
# also included in: intel all, audit --intel, MCP intel mode=keywords
# every command: [--json] [--out report.md] [--html report.html] [--csv report.csv]
```

## What you get

1. **Keyword suggestions** — phrases mined from your own titles, H1/H2/H3,
   anchor text, URL slugs and descriptions (weighted: title/H1 > headings >
   slug > anchors > description), sub-phrases de-duplicated, each with its
   search **intent** (informational / commercial / transactional / local /
   topical), a relative **priority**, and the exact **evidence**
   (`title×1, h1×1, anchor×3`) plus the pages it came from.
2. **Content plan** — what to write or expand next, evidence first:
   expand thin pages that already name a topic, supporting pieces for
   strong topics covered by only one page, buying guides where commercial
   phrases already exist, a local page only when a real place is named on
   the site, and — with `--search` — pages for real queries that already
   bring impressions but no page targets.
3. **Per page** — primary keyword, supporting keywords, intent, the page's
   **problems** (missing/short title, missing description/H1, thin content,
   no question heading, orphan with no internal links, title not mentioning
   its topic) and the **next content action** for that page.
4. **Cannibalization** — pages sharing one primary keyword, with the
   keep/merge/retitle steps.
5. **Site topics** — most-mentioned terms across the site.

## The honesty rule: no invented search volume

Mendserp has **no keyword database**, so it never prints search volume,
difficulty or CPC numbers — those would be invented. Every suggestion is
labelled `demand: not measured` unless you supply your own export:

- Export **Queries** from Google Search Console (or Search Keywords from
  Bing Webmaster Tools) as CSV and pass `--search queries.csv`.
- Then — and only then — suggestions show your **real** impressions, clicks
  and position, real queries no page targets are flagged (striking
  distance positions 4-20 first), and priority gets a small boost from
  your real impressions.

**Priority is relative inside your site**: how strongly your own pages
support a phrase. It is not market demand. Before investing heavily in a
topic, validate demand in Search Console / Bing / Keyword Planner.

Content ideas are working titles built from topics already on your site.
The facts inside them stay `MANUAL` — Mendserp will not invent prices,
reviews, ratings or claims for you. Targeting a keyword never guarantees
ranking for it.
