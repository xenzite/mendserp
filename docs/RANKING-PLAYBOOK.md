# The Mendserp Ranking Playbook — every search engine, honestly

Everything you need to compete for the top positions on **Google, Bing, Yahoo,
DuckDuckGo, Brave, Ecosia, Yandex and Baidu**, plus AI answers from
**ChatGPT, Perplexity, Gemini and Copilot** — done the honest way.

> **The honest truth first:** nobody can guarantee a #1 ranking on any engine.
> Anyone who promises it is selling something. What you *can* do is remove
> every technical blocker, publish the most helpful page for the search
> intent, earn real authority, and be easy for AI assistants to cite. That is
> what this playbook does, step by step. Run `node scripts/audit.mjs ./my-site`
> after each step and watch the **Ranking readiness** and **per-engine**
> scores move.

## 1. Keyword intent — one page, one job

- List the questions your customers actually type. Group them by intent:
  *learn* ("how to..."), *compare* ("best X for Y"), *buy* ("X price near me"),
  *go* (your brand name).
- One page per intent. Two pages chasing the same query compete with each
  other (Mendserp flags duplicate titles/descriptions for this reason).
- Prefer specific, winnable phrases over one giant generic keyword. A small
  site wins "fresh sourdough delivery in Dhamrai" long before "bread".
- Check the current top results: if they are all huge brands, pick a narrower
  angle (audience, location, use case, freshness) instead of copying them.

## 2. Titles and meta descriptions that earn the click

- Title: main keyword early, 10–60 characters, unique per page, written for
  humans. Pattern: `Primary keyword — benefit | Brand`.
- Meta description: 50–160 characters, a mini ad: what, for whom, why you.
  Include a call to action where natural. Unique per page.
- One clear `h1` that matches the intent; `h2`/`h3` in order, phrased like
  the questions people ask (this also feeds AI answers).

## 3. Content depth and E-E-A-T

- Answer the query completely. Thin pages (< 300 words, flagged by Mendserp)
  rarely rank unless the intent is trivial. Depth means covering sub-questions,
  examples, prices, steps, mistakes — not repeating the keyword.
- **Experience:** show first-hand proof (photos, results, process).
- **Expertise:** name the author, show credentials where relevant.
- **Authoritativeness:** cite credible sources, link out to them.
- **Trust:** contact details, policies, HTTPS, honest dates, no fake reviews.
- Update important pages when facts change; stale content decays.

## 4. Internal linking

- Every important page should be reachable in ≤ 3 clicks from the homepage.
- Link related pages with descriptive anchor text ("sourdough delivery
  options"), never "click here".
- Fix broken internal links (Mendserp checks them) — they waste crawl budget
  and trust on every engine.
- Add breadcrumbs on deep sites; mark them up with `BreadcrumbList` schema.

## 5. Image SEO

- Descriptive file names (`sourdough-loaf-dhaka.jpg`, not `IMG_2041.jpg`).
- Real alt text describing the image (never keyword-stuffed, never invented
  by a tool — Mendserp marks missing alt `MANUAL` for this reason).
- `width`/`height` on every image to prevent layout shift.
- Compress and use modern formats (WebP/AVIF); lazy-load below the fold.

## 6. Core Web Vitals and page weight

- Keep HTML lean (Mendserp warns above ~100 KB of HTML), compress responses
  (gzip/brotli), and cache static assets.
- No render-blocking scripts in `<head>`: use `defer`, `async`, or modules
  (Mendserp checks this). Inline only critical CSS.
- Largest Contentful Paint: optimise the hero image/text. Cumulative Layout
  Shift: reserve space for images/ads. Interaction to Next Paint: keep
  JavaScript small and split.
- Test with PageSpeed Insights / Lighthouse; fix the worst template first —
  one template fix lifts every page that uses it.

## 7. Mobile first

- Responsive viewport meta (Mendserp checks it), readable font sizes,
  tap targets ≥ 44px, no horizontal scrolling.
- Most engines index the mobile version. If it is broken on a phone, it is
  broken for ranking.

## 8. Structured data (Schema.org)

- Add JSON-LD with the specific `@type` for the page: `Article`, `Product`,
  `LocalBusiness`, `FAQPage`, `HowTo`, `Recipe`, `Event`...
- Only mark up facts visible on the page. Fake ratings/prices in schema are
  spam and can earn manual penalties.
- Mendserp detects your schema types and writes a `suggested-schema.json`
  skeleton for review in fix mode — never injected automatically.

## 9. Submit and verify on every engine

Do this once per site; it is free everywhere. Verification usually means
adding a meta tag, a DNS TXT record, or uploading a file.

| Engine | Where to submit / verify | Notes |
| --- | --- | --- |
| **Google** | Google Search Console (`search.google.com/search-console`) | Verify domain (DNS) or URL prefix; submit `sitemap.xml`; watch Coverage + Core Web Vitals reports. |
| **Bing** | Bing Webmaster Tools (`bing.com/webmasters`) | Can import your Search Console property. Submit sitemap. |
| **Yahoo** | via Bing | Yahoo Search results are powered by Bing — Bing Webmaster covers it. |
| **DuckDuckGo** | via Bing (+ its own crawler DuckDuckBot) | DuckDuckGo blends Bing results; no separate submission. Allow DuckDuckBot in robots.txt. |
| **Ecosia** | via Bing | Ecosia results come from Bing (and Google in some regions); Bing submission covers it. |
| **Brave** | Brave Search (`search.brave.com`) | Brave runs its own index (Bravebot); no webmaster console — allow Bravebot, keep sitemap fresh, earn links. |
| **Yandex** | Yandex Webmaster (`webmaster.yandex.com`) | Verify, submit sitemap, set region/language targeting; Yandex values hreflang and fast, mobile-friendly pages. |
| **Baidu** | Baidu Ziyuan / Search Resource Platform (`ziyuan.baidu.com`) | Verify and submit sitemap; Chinese-language content, simplified characters, and fast hosting reachable from China matter most. Baiduspider must not be blocked. |
| **AI answers** (ChatGPT, Perplexity, Gemini, Copilot) | No submission form | Be crawlable (see §10), publish `llms.txt`, use schema + answer-shaped headings, and earn citations on trusted sites. Copilot draws on the Bing index; Gemini on Google's. |

**IndexNow** (Bing + Yandex): generate a key file and ping
`https://api.indexnow.org/indexnow` when pages change, so Bing and Yandex
learn about updates in minutes instead of waiting for the next crawl.

Sitemap rules for all engines: list only canonical, indexable, 200-status
URLs; keep `lastmod` honest; reference the sitemap in `robots.txt`; submit
the same sitemap in Search Console, Bing Webmaster, Yandex Webmaster and
Baidu Ziyuan.

## 10. robots.txt — who may crawl you

Mendserp fails the `robots-crawlers` check if you block a major search
crawler. A sane starting point:

```text
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

Per-crawler choices you control:

| Crawler | Who | If you block it |
| --- | --- | --- |
| `Googlebot` | Google Search | You disappear from Google. Never block. |
| `Bingbot` | Bing, Yahoo, DuckDuckGo, Ecosia, Copilot | You disappear from all of them. Never block. |
| `DuckDuckBot` | DuckDuckGo | Loses DuckDuckGo's own crawling. |
| `Bravebot` | Brave Search | Loses Brave's index. |
| `YandexBot` | Yandex | Loses Yandex (big in RU/CIS markets). |
| `Baiduspider` | Baidu | Loses Baidu (essential for China). |
| `GPTBot` / `OAI-SearchBot` | ChatGPT training / ChatGPT search | Blocking GPTBot opts out of training; blocking OAI-SearchBot removes you from ChatGPT search answers. |
| `PerplexityBot` | Perplexity answers | Removes you from Perplexity citations. |
| `ClaudeBot` | Claude | Opts out of Claude's crawling. |
| `CCBot` | Common Crawl (feeds many AI datasets) | Opts out of that dataset. |
| `Google-Extended` | Gemini training (not Search) | Opts out of Gemini training; Google Search ranking is unaffected. |

Rule of thumb: **allow search crawlers always**; allow AI crawlers if you
want AI-answer visibility (most sites should); block only private paths
(`/admin/`, checkout, staging) — and use `noindex`, not robots.txt, for
pages that must stay out of results but still be crawlable.

## 11. Language and region targeting (hreflang)

- Multilingual site? Add `hreflang` alternates (`en`, `bn`, `ru`, `zh-cn`,
  `x-default`) with absolute URLs; every version must link back to all
  others. Mendserp validates the codes.
- Yandex and Baidu lean heavily on language/region signals: set the region
  in Yandex Webmaster, serve Chinese content for Baidu, and keep each
  language on its own URL (never auto-translate by cookie/IP alone).
- Set `<html lang="...">` correctly on every page.

## 12. Backlinks, earned honestly

Authority is the one thing no tool can install for you. Earn it:

- **Digital PR:** publish data, tools, or stories journalists and bloggers
  want to cite; pitch them with a short, specific email.
- **Directories that matter:** Google Business Profile, Bing Places, Apple
  Business Connect, Yelp, TripAdvisor, industry/chamber listings — consistent
  name/address/phone everywhere.
- **Partners and suppliers:** ask to be listed on their "where to buy /
  partners" pages.
- **Community:** genuinely helpful answers in forums and groups, with a link
  only when it truly helps.
- **Guest content** on relevant sites, written for their readers.
- Fix unlinked brand mentions: ask politely for the link.

## 13. Local SEO basics

- Google Business Profile + Bing Places: correct category, hours, photos,
  services; reply to every review.
- Name/address/phone identical on site, profiles and directories.
- `LocalBusiness` schema with address, geo, opening hours.
- Location pages only where you genuinely operate — no doorway pages.

## 14. GEO / AEO — being the AI answer

- Publish `llms.txt` (Mendserp generates it) listing your key pages.
- Write answer-first: a direct 1–2 sentence answer under a question-shaped
  heading, then the detail. AI assistants quote structure like this.
- State facts explicitly (prices, dates, specs) with schema to match.
- Allow the AI crawlers in §10 and keep `robots.txt` clean.
- Earn mentions on sites AI models trust (Wikipedia-adjacent sources,
  major publications, review platforms). Citations follow authority.

## 15. The 30-60-90 day plan

**Days 1–30 — Foundation.** Run Mendserp; fix every Technical failure;
verify Search Console, Bing Webmaster, Yandex Webmaster (and Baidu Ziyuan
if China matters); submit sitemaps; set up IndexNow; fix titles/meta/H1 on
your top 10 pages; claim local profiles.

**Days 31–60 — Content.** Publish or upgrade one page per priority intent;
internal-link them from relevant existing pages; add schema; compress
images; fix Core Web Vitals on the worst template; start digital PR and
directory listings.

**Days 61–90 — Authority and iteration.** Earn 5–10 real links; collect
reviews; check Search Console queries — improve pages ranking 5–20 first
(they are closest to page one); refresh decaying content; re-run Mendserp
monthly and in CI so regressions never ship.

## 16. What NOT to do (black-hat = penalties)

- Keyword stuffing, hidden text, cloaking (different content for crawlers).
- Bought links, link farms, private blog networks, comment spam.
- Fake reviews, fake schema ratings, doorway pages, scraped/spun content.
- Mass AI-generated pages with no added value.
- Blocking competitors' crawlers or copying their content/assets.

Every engine above penalises these, and AI assistants learn to distrust
sites that do them. Shortcuts rent rankings; the playbook above owns them.

---

*Generated as part of Mendserp. Scores are checklist results, not ranking
guarantees — on any engine.*
