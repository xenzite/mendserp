# Mendserp Phase A (v2.1.0)

Free core stays strong; no subscription. Premium (later) is extra workflow only.

## Security category
URL-only audit now grades Security A–F: headers, TLS expiry/trust, cookie
flags, mixed content, SPF/DKIM (common selectors)/DMARC, DNS health
(NS/MX/A/AAAA/CAA). Passive/public checks only — not a penetration test.
Exposed-file probes (`/.env`, `/.git/config`, backups…) run ONLY with
`--security-consent`, on sites you own or are authorized to test; file
content is never stored in the report.

## Competitor comparison
`mendserp compare https://you.example https://rival.example [--json] [--out cmp.md]`
or `mendserp https://you.example --compare https://rival.example`.
Side-by-side category scores, why they are ahead (public evidence),
prioritized fix list. No invented traffic/backlinks/volume/rank.

## Priority + Quick Wins
Every grouped issue: priority score, impact, effort, fix-minutes,
affected pages. Report opens with Fix first (top 5) and Fix in 10 minutes.
Template grouping: `/product/:slug`, `/post/:slug`, `/:id` collapse duplicates.

## Export
`--pdf report.pdf`, `--csv report.csv` (grouped, priority columns, Excel/Sheets),
plus existing MD/HTML/JSON/SARIF.

## API mode (app-ready)
`mendserp serve [--port 8787] [--host 127.0.0.1]`
- `GET /health`
- `POST /v2/audits` `{url, securityConsent?, maxPages?}` → schema v2 JSON
- `POST /v2/compare` `{url, competitor}`
SSRF-guarded, per-IP rate limit (10/min), localhost by default.
