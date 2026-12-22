# Mendserp SEO report

Target: `test/fixtures/bad-site`  
**Site score: 51/100** across 1 page

## Visual summary

```text
Overall score  ██████████░░░░░░░░░░ 51%
Technical      █████████████░░░░░░░ 65%
Content        ████████░░░░░░░░░░░░ 42%
Authority      ░░░░░░░░░░░░░░░░░░░░ 0%
AI-search      ░░░░░░░░░░░░░░░░░░░░ 0%

Google         ███████████░░░░░░░░░ 53%
Bing family    ██████████░░░░░░░░░░ 51%
Yandex         ███████████░░░░░░░░░ 54%
Baidu          ████████████░░░░░░░░ 60%
AI answers     ███████████░░░░░░░░░ 53%
```

## Pages

| Score | Page | Top issues |
|---|---|---|
| 42 | `index.html` | meta-description, canonical, h1 |

## Site-wide checks

| | Check | Detail |
|---|---|---|
| ✅ | duplicate-titles | all titles unique |
| ✅ | duplicate-descriptions | all descriptions unique |
| ✅ | broken-internal-links | all internal links resolve |

## Top fixes
1. **meta-description** — Write a meta description that sells the click.
   - **Why:** The meta description is your free ad copy in search results; a good one earns the click.
   - Impact: **high** · Effort: **manual (needs your content)**
   - **Problem:** meta-description: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```html
<meta name="description" content="[One or two sentences that sell the click: what this page offers and why it is worth visiting.]">
```
   - **Steps:**
   1. Write 1-2 sentences (50-160 characters) that sell the click — Mendserp will not invent this for you.
   2. Open the page file (usually `index.html` or your template/layout file).
   3. Find the closing `</head>` tag and paste the code just above it.
   4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
   - **Verify:** Re-run the audit and check that `meta-description` now passes:
node scripts/audit.mjs test/fixtures/bad-site
2. **canonical** — Add a canonical link to the preferred URL.
   - **Why:** A canonical tells search engines which URL is the real one, so duplicate versions do not split your ranking.
   - Impact: **high** · Effort: **auto (Mendserp can fix it)**
   - **Problem:** canonical: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```html
<link rel="canonical" href="https://example.com/">
```
   - **Steps:**
   1. Open the page file (usually `index.html` or your template/layout file).
   2. Find the closing `</head>` tag and paste the code just above it.
   3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
   - **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
   - **Verify:** Re-run the audit and check that `canonical` now passes:
node scripts/audit.mjs test/fixtures/bad-site
3. **h1** — Use exactly one descriptive h1.
   - **Why:** One clear h1 tells visitors and search engines exactly what the page is about.
   - Impact: **high** · Effort: **manual (needs your content)**
   - **Problem:** h1: 2 h1
   - **Evidence:** index.html — observed: 2 h1 (affected: index.html)
   - **Solution** — copy-paste this:

```html
<!-- You have 2 h1 headings. Keep ONE as the h1 and demote the rest to h2: -->
<h1>Fresh bread daily</h1>
<h2>Order now</h2>
```
   - **Steps:**
   1. Open the page file and find where the main heading belongs, near the top of <body>.
   2. Keep the most important heading as <h1> and change every other <h1> to <h2>.
   3. Save and deploy.
   - **Verify:** Re-run the audit and check that `h1` now passes:
node scripts/audit.mjs test/fixtures/bad-site
4. **schema** — Add valid Schema.org JSON-LD.
   - **Why:** Schema.org data helps search engines and AI assistants understand and cite your content correctly.
   - Impact: **high** · Effort: **manual (needs your content)**
   - **Problem:** schema: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    },
    {
      "@type": "Organization",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    }
  ]
}
</script>
```
   - **Steps:**
   1. This skeleton uses only your existing site name and URL. For richer results, change @type to what the page really is (Article, Product, LocalBusiness, FAQPage...) and add only facts that are true.
   2. Open the page file (usually `index.html` or your template/layout file).
   3. Find the closing `</head>` tag and paste the code just above it.
   4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
   - **Verify:** Paste your page URL into Google's Rich Results Test (search.google.com/test/rich-results) — it should detect the structured data with no errors. Then: Re-run the audit and check that `schema` now passes:
node scripts/audit.mjs test/fixtures/bad-site
5. **sitemap** — Add sitemap.xml and reference it in robots.txt.
   - **Why:** A sitemap helps search engines discover every page, especially new or deep ones.
   - Impact: **high** · Effort: **auto (Mendserp can fix it)**
   - **Problem:** sitemap: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/[another-page]</loc></url>
</urlset>
```
   - **Steps:**
   1. Create a new file named `sitemap.xml` in your site root (the same folder as your home page, so it is served at `/sitemap.xml`).
   2. Paste the content above into it exactly as shown.
   3. Replace anything in [brackets], save, and deploy.
   4. List every important page URL, one <url> block each.
   5. Add the line `Sitemap: https://example.com/sitemap.xml` to robots.txt, and submit the sitemap in Google Search Console and Bing Webmaster Tools.
   - **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
   - **Verify:** Open https://example.com/sitemap.xml in your browser — it should list your URLs with no XML error. Then: Re-run the audit and check that `sitemap` now passes:
node scripts/audit.mjs test/fixtures/bad-site
6. **viewport** — Add a responsive viewport meta tag.
   - **Why:** Without a viewport tag your page renders tiny on phones, and most visitors are on phones.
   - Impact: **high** · Effort: **auto (Mendserp can fix it)**
   - **Problem:** viewport: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```
   - **Steps:**
   1. Open the page file (usually `index.html` or your template/layout file).
   2. Find the closing `</head>` tag and paste the code just above it.
   3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
   - **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
   - **Verify:** Open the page on a phone (or shrink the browser) — it should fit the screen without zooming. Then: Re-run the audit and check that `viewport` now passes:
node scripts/audit.mjs test/fixtures/bad-site
7. **open-graph** — Add og:title, og:description and og:image.
   - **Why:** Open Graph tags control how your link looks when shared; missing tags mean ugly, click-killing previews.
   - Impact: **medium** · Effort: **auto (Mendserp can fix it)**
   - **Problem:** open-graph: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```html
<meta property="og:title" content="Demo Bakery">
<meta property="og:description" content="[One or two sentences that sell the click: what this page offers and why it is worth visiting.]">
<meta property="og:image" content="https://example.com/[your-share-image-1200x630.jpg]">
<meta property="og:url" content="https://example.com/">
<meta property="og:type" content="website">
```
   - **Steps:**
   1. Open the page file (usually `index.html` or your template/layout file).
   2. Find the closing `</head>` tag and paste the code just above it.
   3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
   4. The og:image must be a real, publicly reachable image URL (1200x630 px works best).
   - **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
   - **Verify:** Share the link in a chat or use a social preview checker — title, description and image should appear. Then: Re-run the audit and check that `open-graph` now passes:
node scripts/audit.mjs test/fixtures/bad-site
8. **image-alt** — Add meaningful alt text to every image.
   - **Why:** Alt text lets search engines and blind visitors understand your images; it also helps image search.
   - Impact: **medium** · Effort: **manual (needs your content)**
   - **Problem:** image-alt: 1/1 images missing alt
   - **Evidence:** index.html — observed: 1/1 images missing alt (affected: index.html)
   - **Solution** — copy-paste this:

```html
<!-- Give every image alt text that describes it. Example: -->
<img src="[your-image.jpg]" alt="[Describe this image in a few words]">
<!-- Decorative images only: alt="" -->
```
   - **Steps:**
   1. 1 image(s) on this page have no alt text. Open the page file and find each <img> tag.
   2. Add alt="..." describing that exact image (Mendserp will not invent alt text for you).
   3. Save and deploy.
   - **Verify:** Re-run the audit and check that `image-alt` now passes:
node scripts/audit.mjs test/fixtures/bad-site
9. **word-count** — Expand the page until it fully answers the search intent — depth beats keyword repetition.
   - **Why:** Very thin pages rarely satisfy search intent; depth that answers the query fully is what earns rankings and AI citations.
   - Impact: **high** · Effort: **manual (needs your content)**
   - **Problem:** word-count: 10 words (thin-content warning below 300)
   - **Evidence:** index.html — observed: 10 words (thin-content warning below 300) (affected: index.html)
   - **Solution** — copy-paste this:

```html
<!-- This page has 10 words (aim 300+ that truly answer the search).
     Outline that earns rankings and AI citations:
     1. Direct answer in the first paragraph.
     2. H2 sections for each sub-question visitors ask.
     3. Real examples, prices, steps or proof — only facts that are true.
     4. FAQ at the end with the questions customers actually ask. -->
```
   - **Steps:**
   1. Write the missing content for humans first: answer the search intent fully, in your own words.
   2. Use one h1, then h2 sections; link to related pages on your site.
   3. Save and deploy. Do not pad with repeated keywords — that hurts.
   - **Verify:** Re-run the audit and check that `word-count` now passes:
node scripts/audit.mjs test/fixtures/bad-site
10. **robots-txt** — Add robots.txt (allow crawling, point to sitemap).
   - **Why:** robots.txt tells crawlers what they may index and where your sitemap lives.
   - Impact: **medium** · Effort: **auto (Mendserp can fix it)**
   - **Problem:** robots-txt: missing
   - **Evidence:** index.html — observed: missing (affected: index.html)
   - **Solution** — copy-paste this:

```text
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```
   - **Steps:**
   1. Create a new file named `robots.txt` in your site root (the same folder as your home page, so it is served at `/robots.txt`).
   2. Paste the content above into it exactly as shown.
   3. Replace anything in [brackets], save, and deploy.
   - **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
   - **Verify:** Open https://example.com/robots.txt in your browser — you should see the text above. Then: Re-run the audit and check that `robots-txt` now passes:
node scripts/audit.mjs test/fixtures/bad-site

## Proof trace — recommendation → page → observed → exact change

Do not trust the score; trace it. Each row is one failed check on one specific page, what Mendserp actually observed there, and the recommendation. The full exact change (copy-paste code), why, steps and verify are under Problem → Solution below, and in `--json` as `proof` on every check. Save a baseline (`--json > baseline.json`), apply a change, re-audit, and `scripts/drift.mjs` shows the before/after observed values for that page and check — proof of what changed, not just a score moving.

| Page | Check | Observed | Recommendation |
|---|---|---|---|
| `index.html` | meta-description | missing | Write a meta description that sells the click. |
| `index.html` | canonical | missing | Add a canonical link to the preferred URL. |
| `index.html` | h1 | 2 h1 | Use exactly one descriptive h1. |
| `index.html` | schema | missing | Add valid Schema.org JSON-LD. |
| `index.html` | sitemap | missing | Add sitemap.xml and reference it in robots.txt. |
| `index.html` | viewport | missing | Add a responsive viewport meta tag. |
| `index.html` | open-graph | missing | Add og:title, og:description and og:image. |
| `index.html` | image-alt | 1/1 images missing alt | Add meaningful alt text to every image. |
| `index.html` | word-count | 10 words (thin-content warning below 300) | Expand the page until it fully answers the search intent — depth beats keyword repetition. |
| `index.html` | robots-txt | missing | Add robots.txt (allow crawling, point to sitemap). |
| `index.html` | internal-links | 0 internal / 0 external links | Link to related pages on your own site with descriptive anchor text. |
| `index.html` | meta-description-length | missing | Keep the meta description between 50 and 160 characters. |
| `index.html` | schema-types | no Schema.org types detected | Add Schema.org JSON-LD with a specific @type for this page (Article, Product, LocalBusiness, FAQPage...). |
| `index.html` | lang | missing | Set <html lang="...">. |
| `index.html` | image-dimensions | 1/1 images missing width/height | Add width and height attributes to images to prevent layout shift. |
| `index.html` | twitter-card | missing | Add twitter:card meta. |
| `index.html` | llms-txt | missing | Add llms.txt (a proposed convention some AI tools read; Google does not use it — low weight, cheap to add). |
| `index.html` | favicon | missing | Add a favicon. |
| `index.html` | favicon-sizes | no favicon sizes declared | Add favicon sizes (e.g. 32x32, 180x180 apple-touch-icon) or an SVG favicon. |
| `index.html` | external-links | 0 external / 0 internal links | Cite credible external sources where you make claims. |

## Problem → Solution (every failed check)

### ❌ meta-description

- **Problem:** meta-description: missing
- **Why:** The meta description is your free ad copy in search results; a good one earns the click.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<meta name="description" content="[One or two sentences that sell the click: what this page offers and why it is worth visiting.]">
```
- **Steps:**
1. Write 1-2 sentences (50-160 characters) that sell the click — Mendserp will not invent this for you.
2. Open the page file (usually `index.html` or your template/layout file).
3. Find the closing `</head>` tag and paste the code just above it.
4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Verify:** Re-run the audit and check that `meta-description` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ canonical

- **Problem:** canonical: missing
- **Why:** A canonical tells search engines which URL is the real one, so duplicate versions do not split your ranking.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<link rel="canonical" href="https://example.com/">
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Find the closing `</head>` tag and paste the code just above it.
3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Re-run the audit and check that `canonical` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ h1

- **Problem:** h1: 2 h1
- **Why:** One clear h1 tells visitors and search engines exactly what the page is about.
- **Evidence:** index.html — observed: 2 h1 (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- You have 2 h1 headings. Keep ONE as the h1 and demote the rest to h2: -->
<h1>Fresh bread daily</h1>
<h2>Order now</h2>
```
- **Steps:**
1. Open the page file and find where the main heading belongs, near the top of <body>.
2. Keep the most important heading as <h1> and change every other <h1> to <h2>.
3. Save and deploy.
- **Verify:** Re-run the audit and check that `h1` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ schema

- **Problem:** schema: missing
- **Why:** Schema.org data helps search engines and AI assistants understand and cite your content correctly.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    },
    {
      "@type": "Organization",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    }
  ]
}
</script>
```
- **Steps:**
1. This skeleton uses only your existing site name and URL. For richer results, change @type to what the page really is (Article, Product, LocalBusiness, FAQPage...) and add only facts that are true.
2. Open the page file (usually `index.html` or your template/layout file).
3. Find the closing `</head>` tag and paste the code just above it.
4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Verify:** Paste your page URL into Google's Rich Results Test (search.google.com/test/rich-results) — it should detect the structured data with no errors. Then: Re-run the audit and check that `schema` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ sitemap

- **Problem:** sitemap: missing
- **Why:** A sitemap helps search engines discover every page, especially new or deep ones.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/[another-page]</loc></url>
</urlset>
```
- **Steps:**
1. Create a new file named `sitemap.xml` in your site root (the same folder as your home page, so it is served at `/sitemap.xml`).
2. Paste the content above into it exactly as shown.
3. Replace anything in [brackets], save, and deploy.
4. List every important page URL, one <url> block each.
5. Add the line `Sitemap: https://example.com/sitemap.xml` to robots.txt, and submit the sitemap in Google Search Console and Bing Webmaster Tools.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Open https://example.com/sitemap.xml in your browser — it should list your URLs with no XML error. Then: Re-run the audit and check that `sitemap` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ viewport

- **Problem:** viewport: missing
- **Why:** Without a viewport tag your page renders tiny on phones, and most visitors are on phones.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Find the closing `</head>` tag and paste the code just above it.
3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Open the page on a phone (or shrink the browser) — it should fit the screen without zooming. Then: Re-run the audit and check that `viewport` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ open-graph

- **Problem:** open-graph: missing
- **Why:** Open Graph tags control how your link looks when shared; missing tags mean ugly, click-killing previews.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<meta property="og:title" content="Demo Bakery">
<meta property="og:description" content="[One or two sentences that sell the click: what this page offers and why it is worth visiting.]">
<meta property="og:image" content="https://example.com/[your-share-image-1200x630.jpg]">
<meta property="og:url" content="https://example.com/">
<meta property="og:type" content="website">
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Find the closing `</head>` tag and paste the code just above it.
3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
4. The og:image must be a real, publicly reachable image URL (1200x630 px works best).
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Share the link in a chat or use a social preview checker — title, description and image should appear. Then: Re-run the audit and check that `open-graph` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ image-alt

- **Problem:** image-alt: 1/1 images missing alt
- **Why:** Alt text lets search engines and blind visitors understand your images; it also helps image search.
- **Evidence:** index.html — observed: 1/1 images missing alt (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- Give every image alt text that describes it. Example: -->
<img src="[your-image.jpg]" alt="[Describe this image in a few words]">
<!-- Decorative images only: alt="" -->
```
- **Steps:**
1. 1 image(s) on this page have no alt text. Open the page file and find each <img> tag.
2. Add alt="..." describing that exact image (Mendserp will not invent alt text for you).
3. Save and deploy.
- **Verify:** Re-run the audit and check that `image-alt` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ word-count

- **Problem:** word-count: 10 words (thin-content warning below 300)
- **Why:** Very thin pages rarely satisfy search intent; depth that answers the query fully is what earns rankings and AI citations.
- **Evidence:** index.html — observed: 10 words (thin-content warning below 300) (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- This page has 10 words (aim 300+ that truly answer the search).
     Outline that earns rankings and AI citations:
     1. Direct answer in the first paragraph.
     2. H2 sections for each sub-question visitors ask.
     3. Real examples, prices, steps or proof — only facts that are true.
     4. FAQ at the end with the questions customers actually ask. -->
```
- **Steps:**
1. Write the missing content for humans first: answer the search intent fully, in your own words.
2. Use one h1, then h2 sections; link to related pages on your site.
3. Save and deploy. Do not pad with repeated keywords — that hurts.
- **Verify:** Re-run the audit and check that `word-count` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ robots-txt

- **Problem:** robots-txt: missing
- **Why:** robots.txt tells crawlers what they may index and where your sitemap lives.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```text
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```
- **Steps:**
1. Create a new file named `robots.txt` in your site root (the same folder as your home page, so it is served at `/robots.txt`).
2. Paste the content above into it exactly as shown.
3. Replace anything in [brackets], save, and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Open https://example.com/robots.txt in your browser — you should see the text above. Then: Re-run the audit and check that `robots-txt` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ internal-links

- **Problem:** internal-links: 0 internal / 0 external links
- **Why:** Internal links spread authority, help crawlers discover pages, and guide visitors to your important content.
- **Evidence:** index.html — observed: 0 internal / 0 external links (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- Link to related pages on your own site with descriptive words: -->
<p>See also our <a href="/[related-page]">[descriptive link text]</a>.</p>
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Paste or edit the code inside `<body>...</body>` where the content belongs.
3. Replace anything in [brackets] with your own real content, then save and deploy.
- **Verify:** Re-run the audit and check that `internal-links` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ meta-description-length

- **Problem:** meta-description-length: missing
- **Why:** Descriptions outside the sweet spot get truncated or ignored, wasting your chance to sell the click.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- Now (0 chars):  -->
<meta name="description" content=" [Add one short benefit or call to action.]">
```
- **Steps:**
1. Your meta description must be 50-160 characters; longer text gets cut off in search results.
2. Open the page file and replace the existing <meta name="description" ...> line with the one above.
3. Edit the words so it still reads naturally, save, and deploy.
- **Verify:** Count the characters (aim 50-160), then: Re-run the audit and check that `meta-description-length` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ schema-types

- **Problem:** schema-types: no Schema.org types detected
- **Why:** Named Schema.org types (Article, Product, LocalBusiness...) unlock rich results and help AI assistants classify and cite you.
- **Evidence:** index.html — observed: no Schema.org types detected (affected: index.html)
- **Solution** — copy-paste this:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    },
    {
      "@type": "Organization",
      "name": "Demo Bakery",
      "url": "https://example.com/"
    }
  ]
}
</script>
```
- **Steps:**
1. This skeleton uses only your existing site name and URL. For richer results, change @type to what the page really is (Article, Product, LocalBusiness, FAQPage...) and add only facts that are true.
2. Open the page file (usually `index.html` or your template/layout file).
3. Find the closing `</head>` tag and paste the code just above it.
4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Verify:** Paste your page URL into Google's Rich Results Test (search.google.com/test/rich-results) — it should detect the structured data with no errors. Then: Re-run the audit and check that `schema-types` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ lang

- **Problem:** lang: missing
- **Why:** The lang attribute helps search engines, screen readers and translators know your page language.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<html lang="en">
```
- **Steps:**
1. Open the page file and find the opening <html> tag at the very top.
2. Add lang="en" (or your real language code, e.g. "bn" for Bangla, "es" for Spanish) as shown.
3. Save and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Re-run the audit and check that `lang` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ image-dimensions

- **Problem:** image-dimensions: 1/1 images missing width/height
- **Why:** Width and height stop the page jumping around while images load, which visitors and Google both dislike.
- **Evidence:** index.html — observed: 1/1 images missing width/height (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- Add the real width and height of each image (in pixels): -->
<img src="[your-image.jpg]" alt="[description]" width="[1200]" height="[630]">
```
- **Steps:**
1. 1 image(s) have no width/height, so the page jumps while they load.
2. Open the page file, find each <img> tag, and add its real width and height attributes.
3. Save and deploy.
- **Verify:** Reload the page slowly (DevTools > Network > Slow 4G) — text should not jump as images load. Then: Re-run the audit and check that `image-dimensions` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ twitter-card

- **Problem:** twitter-card: missing
- **Why:** A Twitter card makes shared links show a rich preview instead of a bare URL.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<meta name="twitter:card" content="summary_large_image">
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Find the closing `</head>` tag and paste the code just above it.
3. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Re-run the audit and check that `twitter-card` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ llms-txt

- **Problem:** llms-txt: missing
- **Why:** llms.txt is a proposed convention some AI tools read; Google has said it does not use it, so it carries low weight here — cheap to add, never a substitute for crawlable content.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```markdown
# Demo Bakery

> [One or two sentences that sell the click: what this page offers and why it is worth visiting.]

## Pages
- [Home](https://example.com/)
- [About](https://example.com/[about])
```
- **Steps:**
1. Create a new file named `llms.txt` in your site root (the same folder as your home page, so it is served at `/llms.txt`).
2. Paste the content above into it exactly as shown.
3. Replace anything in [brackets], save, and deploy.
- **Or let Mendserp apply it** (dry-run first, approve, then --write):

```bash
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com          # dry-run: shows the plan, writes nothing
node scripts/fix.mjs test/fixtures/bad-site --base https://example.com --write  # apply after you approve the plan
```
- **Verify:** Open https://example.com/llms.txt in your browser — you should see the text above. Then: Re-run the audit and check that `llms-txt` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ favicon

- **Problem:** favicon: missing
- **Why:** A favicon makes your site recognisable in tabs, bookmarks and search results.
- **Evidence:** index.html — observed: missing (affected: index.html)
- **Solution** — copy-paste this:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```
- **Steps:**
1. Put your icon files (favicon.ico, favicon.svg, apple-touch-icon.png 180x180) in your site root.
2. Open the page file (usually `index.html` or your template/layout file).
3. Find the closing `</head>` tag and paste the code just above it.
4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Verify:** Reload the page — your icon should show in the browser tab. Then: Re-run the audit and check that `favicon` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ favicon-sizes

- **Problem:** favicon-sizes: no favicon sizes declared
- **Why:** Declared favicon sizes (or SVG/apple-touch-icon) keep your icon crisp in tabs, bookmarks, home screens and search results.
- **Evidence:** index.html — observed: no favicon sizes declared (affected: index.html)
- **Solution** — copy-paste this:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
```
- **Steps:**
1. Put your icon files (favicon.ico, favicon.svg, apple-touch-icon.png 180x180) in your site root.
2. Open the page file (usually `index.html` or your template/layout file).
3. Find the closing `</head>` tag and paste the code just above it.
4. Replace anything in [brackets] with your own real text or URL, then save and deploy.
- **Verify:** Reload the page — your icon should show in the browser tab. Then: Re-run the audit and check that `favicon-sizes` now passes:
node scripts/audit.mjs test/fixtures/bad-site

### ❌ external-links

- **Problem:** external-links: 0 external / 0 internal links
- **Why:** Linking to credible sources supports your claims (E-E-A-T) and helps engines place your page in its topic neighbourhood.
- **Evidence:** index.html — observed: 0 external / 0 internal links (affected: index.html)
- **Solution** — copy-paste this:

```html
<!-- Cite a credible source where you make a claim: -->
<p>According to <a href="https://[credible-source.example/page]" rel="noopener">[source name]</a>, ...</p>
```
- **Steps:**
1. Open the page file (usually `index.html` or your template/layout file).
2. Paste or edit the code inside `<body>...</body>` where the content belongs.
3. Replace anything in [brackets] with your own real content, then save and deploy.
- **Verify:** Re-run the audit and check that `external-links` now passes:
node scripts/audit.mjs test/fixtures/bad-site

## Ranking readiness

| Area | Score |
|---|---|
| Technical | `█████████████░░░░░░░ 65%` |
| Content | `████████░░░░░░░░░░░░ 42%` |
| Authority | `░░░░░░░░░░░░░░░░░░░░ 0%` |
| AI-search | `░░░░░░░░░░░░░░░░░░░░ 0%` |

### Per-engine readiness

| Engine | Readiness |
|---|---|
| Google | `███████████░░░░░░░░░ 53%` |
| Bing family (Bing, Yahoo, DuckDuckGo, Ecosia) | `██████████░░░░░░░░░░ 51%` |
| Yandex | `███████████░░░░░░░░░ 54%` |
| Baidu | `████████████░░░░░░░░ 60%` |
| AI answers (ChatGPT, Perplexity, Gemini, Copilot) | `███████████░░░░░░░░░ 53%` |

_On-page signals only: real authority comes from earned links, reviews and content quality — see docs/RANKING-PLAYBOOK.md. No score guarantees a top position on any engine._

## Your next 3 steps
1. Fix **meta-description** — Write a meta description that sells the click.
2. Let Mendserp fix **canonical** — Add a canonical link to the preferred URL.
3. Fix **h1** — Use exactly one descriptive h1.

_Generated by Mendserp. A score is a checklist result, not a ranking guarantee._
