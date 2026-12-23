# Proof — case study and benchmark (#27)

Mendserp's claim is narrow and checkable: **audit → safe fix → verify,
with a proof trace for every change.** This page records what has
actually been measured, and what has not. A score is a checklist
result, not a ranking guarantee — nothing here promises traffic.

## Case study: ZoliCart (recorded 2026-12-22)

A real live homepage audited with Mendserp (then named Ranklume)
before and after applying the report's fixes:

| | Before | After |
| --- | --- | --- |
| **Score** | **75/100** | **92/100** |
| Passing checks | 22 | 26 |
| Meta description length | 178 chars (fail) | 143 chars (pass) |
| Open Graph | title/description missing | complete |
| H1 | 0 (fail) | present |
| `llms.txt` | missing | present |
| Technical / Content / Authority / AI-search | 89 / 74 / 18 / 69 | 89 / 94 / 82 / 100 |

Still failing after, honestly recorded: `image-dimensions`
(39/41 images without width/height), `page-weight` (326 KB HTML),
`render-blocking` (1 head script), `external-links` (0 external).
The score moved because specific checks flipped pass — each one is
traceable in the before/after reports, which is the point of the
proof trace (v0.8.2) and drift attribution: when a page improves,
Mendserp shows exactly what changed and why.

What this does **not** prove: ranking movement, traffic, or sales.
Those depend on content, links, competition and time. Anyone who
shows you a checklist score as a ranking promise is selling
something.

Reproduce the pattern on your own site:

```bash
node scripts/audit.mjs https://your-site.example.com --ci > baseline.json
node scripts/fix.mjs ./your-site --base https://your-site.example.com          # dry-run diff
node scripts/fix.mjs ./your-site --base https://your-site.example.com --write  # after approval
node scripts/audit.mjs https://your-site.example.com --ci > current.json
node scripts/drift.mjs baseline.json current.json   # per-check before/after proof
```

## Deterministic proof suite (golden fixtures)

```bash
node scripts/benchmark.mjs --proof            # or: npm run proof
node scripts/benchmark.mjs --proof --json
```

Frozen fixture sites (Next.js SSR, Astro, WordPress, SPA shell,
ecommerce, local business) are audited repeatedly and must produce
identical scores and exact failed-check sets vs
`test/golden/expected.json`, with **0 false positives / 0 false
negatives** against those expectations and a pages/sec throughput
figure. Exit code `1` on any mismatch, so CI catches engine drift.
This proves the checker is stable and its verdicts on known inputs
are locked — it does not prove the checklist itself is complete,
which is why weights and reasoning are published in
[SCORING.md](SCORING.md) for argument.

## Throughput benchmark

```bash
npm run benchmark
```

Measures audit/report throughput on the fixture sites in pages/sec,
no network — parser speed, stated honestly. Live audits are dominated
by fetching, which the crawler parallelises with a per-host rate
limit.

## Test suite

```bash
npm test                                   # Node, zero dependencies
python3 -m unittest discover -s python     # Python edition
```

Counts per release are recorded in [CHANGELOG.md](../CHANGELOG.md).
BYOK features (PageSpeed field data, prompt spot-check, Tier-D
providers) are tested with mocked providers — no real API keys in
tests, ever — and dry-run modes are asserted to send nothing.
