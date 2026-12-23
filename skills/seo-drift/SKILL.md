---
name: seo-drift
description: "Catch regressions over time: dated audit baselines, diffing scores/checks, alerting on blockers. Use after deploys or for monthly monitoring."
---
# SEO drift monitoring

## When to use
The user wants to know if SEO broke after a deploy, or wants a monthly 'did anything regress?' check.

**Ask for first:** Site URL/folder, deploy cadence, and where baselines may be stored (repo or reports folder). Agree what counts as urgent (blockers) vs noise.
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
with `${CLAUDE_PLUGIN_ROOT}/`). Node >= 20, no API keys.

## Workflow (beginner A-Z)
1. Run the audit before changing anything:
   ```bash
   node scripts/audit.mjs <site-url> --crawl --json > baseline-YYYY-MM-DD.json
   node scripts/audit.mjs <site-url> --crawl --json > current-YYYY-MM-DD.json
   node scripts/drift.mjs baseline-YYYY-MM-DD.json current-YYYY-MM-DD.json
   # After a deploy, ping only the URLs that changed (dry-run first):
   node scripts/indexnow.mjs https://example.com/changed-page --key <owner-key>
   ```
2. **Show the visual percent summary first**, before any detail — copy the
   report's bars (overall, Technical / Content / Authority / AI-search,
   per-engine readiness) and lead with the Technical bar, e.g.
   `Technical ███████████░░░░░░░░░ 53%`. Say in one plain sentence what it means.
3. Create the baseline: crawl-audit to dated JSON, commit/store it with the deploy tag. A baseline nobody can find later is useless.
4. After each deploy (or monthly), re-run the identical command — same target, same flags — and compare with `node scripts/drift.mjs baseline.json current.json` (add `--json` for machine output; exit code 1 means something regressed — useful in CI). Read overall score, each readiness bar, and every check that flipped pass→fail or fail→pass, with affected page counts. After fixing a regression, ping the changed URLs with `scripts/indexnow.mjs <url> --key <owner-key>` (dry-run by default; `--write` submits; the owner's key file must be live at `https://<host>/<key>.txt` — never invent or share the key).
5. Triage flips blocker-first: `robots-crawlers`, `indexable`, `canonical-match`, `sitemap`, `broken-internal-links` regressions are same-day fixes; a 2-point content wobble is a note, not an alarm.
6. Separate real drift from audit-scope change: new pages, cap reached (100 pages), or a changed base URL will move scores without anything breaking. Say which it is.
7. Report visual bars baseline → now first, then flipped checks as Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify, then either fix (dry-run first) or record an accepted change and roll the baseline forward.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** All checks, diffed over time; especially blockers and site-wide duplicates.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Console coverage/impression drift, traffic seasonality, competitor changes, deploy log correlation, uptime/certificate expiry.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** After a theme update the score falls 82 → 61; `canonical` and `schema` flipped to fail on every page.
- **Why:** The new theme dropped canonical and JSON-LD output site-wide — a template regression, not a content problem.
- **Solution:**
  ```text
  Baseline 2026-12-01: Overall 82%  Technical 90%
  Now      2026-12-22: Overall 61%  Technical 64%
  Flipped: canonical (48 pages), schema (48 pages)
  ```
- **Steps:**
  1. Run `node scripts/drift.mjs baseline.json current.json` to list flipped checks and page counts.
  2. Restore canonical/schema output in the theme template; dry-run any Mendserp fix first.
  3. Re-audit, confirm bars return to baseline, then save the new dated baseline.
- **Verify:** Post-fix audit matches or beats baseline bars; the drift report and new baseline are stored with the date.

## Safety
Never silently re-baseline to hide a regression, and never ping IndexNow/consoles with URLs that did not change. Monitoring catches breakage; it guarantees no ranking.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
