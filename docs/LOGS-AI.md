# Logs + AI (v1.2) — log analyser, AI citability, AI bots, CWV lab, extraction, monitoring

Original implementation, zero dependencies. Every command renders the
**visual percent summary** first, then **Problem → Why → Solution → Steps →
Verify** with a proof trace, in Markdown / HTML / JSON / CSV
(`--out` / `--html` / `--json` / `--csv`). English only. A score is a
checklist result, never a ranking or citation guarantee.

## #10 Server-log analyser (local only)

```bash
node scripts/intel.mjs logs access.log --sitemap sitemap.xml --robots robots.txt
node scripts/intel.mjs logs cloudflare.jsonl --known crawl.json --html logs.html --csv logs.csv
node scripts/audit.mjs ./my-site --base https://example.com --logs access.log --sitemap sitemap.xml
```

- **Formats auto-detected per line:** Apache/Nginx combined + common,
  Cloudflare Logpush JSON lines, Vercel JSON log lines, generic JSON
  access logs (`remote_addr`/`request`/`status`/`http_user_agent`…).
- **Local only:** the log file is read from your disk. Nothing is uploaded,
  no API key, no account. IPs stay in your report — treat reports as
  private operational data.
- **Bots:** Googlebot, Bingbot, DuckDuckBot, YandexBot, Baiduspider,
  Applebot, SEO crawlers, and the AI catalog (below) — hits, unique URLs,
  IPs, errors, last seen.
- **Crawl waste:** bot hits on 404/410, 5xx, redirects, assets, junk
  parameters (`utm_*`, `sort`, `filter`, session ids), exact duplicate
  fetches — count + share of bot hits + top wasted URLs.
- **Orphan / uncrawled:** pass `--sitemap sitemap.xml` or `--known`
  (sitemap XML, a Mendserp crawl/audit JSON, or one-URL-per-line list).
  *Uncrawled* = known URL no Google/Bing/AI bot visited in the window.
  *Orphan-crawled* = visited URL in neither set.
- **UA-spoof warning:** a User-Agent is a claim anyone can type. Mendserp
  flags famous-bot UAs with the wrong shape, search bots using POST or
  hitting login/admin paths, one IP claiming several bot identities, and
  famous-bot UAs from private IPs. That is a warning, not a verdict:
  verify with reverse+forward DNS or the operator's published IP ranges
  before trusting or blocking. Never whitelist by UA alone.
- Use a 7–30 day window; a one-day log makes uncrawled/never-visited
  conclusions meaningless.

## #23 AI bot analytics

```bash
node scripts/intel.mjs ai-bots access.log --robots robots.txt
```

Every tracked AI fetcher is classified by purpose — **ai-search**
(OAI-SearchBot, PerplexityBot, Timpibot: fetch to answer/cite),
**ai-user** (ChatGPT-User, Claude-Web, Perplexity-User,
Meta-ExternalFetcher: fetch because a user asked), **ai-training**
(GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended,
Bytespider, Amazonbot, Meta-ExternalAgent, cohere-ai, Diffbot, AI2Bot) —
crossed with your robots.txt verdict (allowed / blocked + rule), hits,
URLs, errors, last seen. Blocked-but-still-fetching and
allowed-but-never-visited both get exact next steps. Blocking training
bots while allowing AI-search bots is a legitimate policy; Mendserp shows
your current choice, it does not choose for you.

## #22 AI citability score

```bash
node scripts/intel.mjs citability ./my-site --base https://example.com
node scripts/audit.mjs ./my-site --base https://example.com --citability
```

Per-page 0–100 weighted checklist (weights sum to 100):

| Check | Weight | Passes when |
|---|---:|---|
| direct-answer | 18 | First paragraph is a 20–90 word direct answer, not a welcome/intro |
| question-headings | 12 | ≥2 H2+ headings phrased as real questions |
| structured-lists | 10 | At least one real `<ul>`/`<ol>`/`<table>` |
| evidence-stats | 10 | ≥2 concrete numbers (%, users, ms, price…) |
| citations | 10 | ≥1 external source link |
| schema | 10 | Article/FAQPage/HowTo/Product/Organization/Person/WebPage JSON-LD |
| definition | 8 | Opening defines the topic ("X is a …") |
| author-date | 8 | Author + published/modified date present |
| chunkability | 8 | ≥3 paragraphs, none over 120 words |
| entity-clarity | 6 | Title + exactly one H1 + meta description |

Every failed check carries the exact fix (copy-paste snippet built from
your own title/H1, `MANUAL` where only you can write the true words),
steps, and verify. Site-level: robots.txt blocking AI-search fetchers and
a missing `llms.txt` are flagged too (honest note included: Google says
it does not use llms.txt). **Readiness, not a promise** — no tool can
guarantee an AI assistant will cite you.

## #12 Core Web Vitals lab (your Chrome) + optional PSI field data

```bash
node scripts/intel.mjs cwv https://example.com
node scripts/intel.mjs cwv ./dist/index.html --chrome /path/to/chrome
node scripts/audit.mjs https://example.com --cwv
MENDSERP_PSI_KEY=your-key node scripts/intel.mjs cwv https://example.com --psi
```

- **Lab:** Mendserp drives a Chrome/Chromium you already have over the
  DevTools protocol (hand-rolled WebSocket client, zero dependencies,
  nothing downloaded) and measures **LCP, CLS, TBT** (lab proxy for INP),
  FCP and the LCP element with `PerformanceObserver`, 4× CPU throttle by
  default (`--cpu-throttle`, `--settle-ms` to tune). Labelled **LAB**
  everywhere: a single run on your machine, diagnostic only. Run it 3×
  and compare medians before concluding anything.
- **Assets:** cache headers (long `max-age` + `immutable` for fingerprinted
  statics), compression (brotli/gzip on text assets), oversized images
  (>200 KB), legacy PNG/JPEG vs WebP/AVIF, render-blocking scripts, total
  page weight — each with the exact server/snippet fix.
- **Field (optional, BYOK):** `--psi` calls PageSpeed Insights with
  **your** key from `MENDSERP_PSI_KEY` (or `PAGESPEED_API_KEY`). Mendserp
  ships no key, never stores or prints yours. The report separates
  **FIELD** (CrUX 28-day real users: LCP/CLS/INP — what ranking uses)
  from **PSI LAB** (Lighthouse) and from Mendserp's own lab. No CrUX data
  yet (low traffic) is reported honestly, not filled in.
- No Chrome installed: asset analysis still runs where possible and the
  report says exactly how to enable the lab. Nothing is downloaded.

Thresholds (good): LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms.

## #11 Custom extraction (CSS / regex → CSV/JSON)

```bash
node scripts/intel.mjs extract ./my-site \
  --rule heading=css:h1 --rule skus=css:.item@data-sku \
  --rule prices='regex:/\$(\d+)/' --csv extracted.csv --json
node scripts/intel.mjs extract ./my-site --rules rules.json
```

`rules.json`: `[{"name":"heading","type":"css","selector":"h1"},
{"name":"price","type":"regex","pattern":"\\$(\\d+)"}]`
(optional per rule: `attr` — `text` default, `html`, or an attribute
name; `all:false` for first match only; regex `flags`, `group`).

CSS subset (anything else is a clear error, never a guess): `tag`, `*`,
`.class`, `#id`, `[attr]`, `[attr=v]`, `[attr*=v]`, `[attr^=v]`,
`[attr$=v]`, descendant, child `>`, comma groups. Regex runs on served
HTML (cap 2 MB/page, 1000 matches/rule); named groups are joined with
` | `. CSV has one row per page, values joined with ` | `; JSON keeps
arrays. A rule matching nothing is an issue with a fix, not a silent
empty. Extraction reads local files — only extract sites you own or may
scrape under their terms.

## #17 Monitoring & alerts (local cron / CI)

```bash
# 1. Baseline once (commit it; refresh only after reviewed changes)
node scripts/audit.mjs https://example.com --crawl --ci > mendserp-baseline.json
# 2. Generate a plan (dry-run; --write creates, never overwrites)
node scripts/intel.mjs monitor-plan https://example.com --schedule "0 6 * * *" --write
# 3. Each run: audit, compare, alert on drift
node scripts/audit.mjs https://example.com --crawl --ci > current.json
node scripts/intel.mjs monitor mendserp-baseline.json current.json \
  --target https://example.com --max-drop 5 --fail-under 80 \
  --payload-out payloads/ --send --ci   # exit 1 when alerting (CI)
```

Alert when: score drop ≥ `--max-drop`, score < `--fail-under`, any new
critical check, or regressions ≥ `--max-regressions` (default 1).
Payloads are always generated (`webhook.json` Slack/Discord-compatible,
`telegram.json`, `email.json`, `alert.eml`) with **env placeholders, never
secret values**. Sending happens **only** when the matching env is
configured **and** an alert triggers:

| Channel | Env (yours, never committed) |
|---|---|
| Webhook | `MENDSERP_WEBHOOK_URL` |
| Telegram | `MENDSERP_TELEGRAM_BOT_TOKEN` + `MENDSERP_TELEGRAM_CHAT_ID` |
| Email | `MENDSERP_EMAIL_WEBHOOK_URL` (your provider's send webhook) + `MENDSERP_ALERT_EMAIL`, or send `alert.eml` with your own mailer |

No env = payload generation only, reported as `not-configured`, never an
error. Send results are redacted; tokens/URLs never appear in reports or
logs. The generated GitHub Actions workflow reads the same names from
repo Secrets.
