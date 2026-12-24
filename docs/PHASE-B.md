# Mendserp Phase B (v2.2.0)

Gemini + ChatGPT advice, merged. **Free core stays strong** — every check
below runs in the free URL-only audit. Premium is extra workflow only
(workspace/tasks/portal/monthly), labelled premium here; in the open-source
core those are local JSON models, not gated. No subscription. No invented
traffic/volume/rank/backlinks/DA-DR; impact is qualitative only. Every issue
keeps Problem → Why → Exact Solution → A-to-Z steps → Code → Verify.

## In every auto audit (`mendserp https://example.com`)
- **Platform-specific fix guides** — WordPress / Shopify / Next.js / Nuxt /
  Astro / Hugo / Plain HTML detected; every issue says where to click/edit
  on that platform.
- **Trust page checker** — Privacy, Terms, Contact, Refund/Returns,
  Shipping/Delivery, About/Author (shop-aware).
- **WhatsApp/checkout friction** — WhatsApp/Messenger link, forced account
  vs guest checkout, payment methods (bKash/Nagad/COD/cards), delivery info.
- **Freshness + dead references** — stale dates (>2y), lorem ipsum,
  "coming soon", placeholder `#` links.
- **Brand fact consistency** — brand name/phone/email across og:site_name,
  Organization schema and pages.
- **Payment/product schema alignment** — schema price vs visible price,
  missing priceCurrency.
- **GEO/AI citation readiness preview** — llms.txt, AI-bot blocking,
  direct-answer opening, question headings, author/date, schema, lists;
  shows what an AI assistant would see. Readiness only, never a guarantee.
- **Business owner view** — plain-language summary at the top of Phase B.
- **Search Intent Detector** — informational/commercial/transactional/
  navigational/local from URL/title/H1 wording (not volume data).
- **Content Cannibalization Detector** — title/H1 overlap clusters.
- **Broken Image Detector** — empty src (static) + live HTTP check helper.
- **JS Dependency Analyzer** — library versions from file names (old
  jQuery/Angular/Bootstrap flagged), script/third-party counts.
- **Domain Trust Checker** — signal-by-signal checklist (HTTPS, TLS,
  security grade, trust pages, brand consistency). NOT DA/DR.
- **Privacy Leak Detector** — PII in URL parameters, tracker count,
  trackers without a Privacy Policy.
- **Page Experience Analyzer** — viewport, image dimensions (CLS risk),
  hero fetchpriority/preload (LCP). Lab/field CWV: `intel cwv`.
- **SEO Impact Estimator** — high/medium/low qualitative buckets only.

## Local tools (`mendserp phase-b …`)
```bash
mendserp phase-b vault-save audit.json [--dir mendserp-vault]   # offline report vault
mendserp phase-b vault-list [--dir mendserp-vault]
mendserp phase-b snapshot audit.json --out snap.json            # change-detector fingerprint
mendserp phase-b diff before.json after.json                    # resolved/new/changed pages
mendserp phase-b share-card before.json after.json --out card.svg   # before/after share card (svg|html)
mendserp phase-b watch watchlist.json                           # downtime / robots.txt change / SSL <15d alerts (exit 1 on alert; schedule with cron/Actions)
```

## Premium workflow models (local, ungated in OSS)
```bash
mendserp phase-b tasks audit.json --out tasks.json              # SEO Task Management (JOB-001…)
mendserp phase-b portal audit.json --brand "Your Agency" --client Acme --out portal.html  # White-label Client Portal
mendserp phase-b monthly snap1.json snap2.json                  # Automated Monthly Comparison (vault + schedule)
```
Client Workspace is the `createWorkspace`/`addClientSite` model in
`mendserp/phase-b`. Hosted multi-client portal, scheduled monthly runs and
share links are the future Premium app layer — the free audit itself is
never weakened.
