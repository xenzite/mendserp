---
name: seo-voice
description: "Spoken-answer readiness: question-shaped headings, short direct answers, local and FAQ structure. Use when users ask assistants about the business or topic."
---
# Voice-search readiness

## When to use
Customers ask Siri/Google Assistant/Alexa for the business or answers, or the user asks about voice search.

**Ask for first:** The questions customers actually ask aloud, business details if local, and the languages spoken (e.g. Bangla + English).
If the target or base URL is missing, ask once; do not guess a production URL.
Commands below run from the Mendserp repo root (in Claude Code, prefix paths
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
3. Audit the target pages: voice answers are usually read from a featured snippet, local listing, or AI answer — so the page needs a short, extractable answer, not only marketing copy.
4. Shape content as questions people speak: H2 = the full question ('How much does delivery cost in Dhamrai?'), first sentence = the direct answer in ≤40 words, detail after.
5. Local voice basics: consistent name/address/phone, hours, and LocalBusiness schema (see seo-local) so 'near me' and 'open now' queries can be answered.
6. Add FAQPage schema only for questions and answers visibly on the page, worded as spoken. Keep answers current — a read-aloud wrong price is worse than no answer.
7. Test by asking a real assistant the target questions, note which source it reads, and improve that page's answer block. Re-audit after edits.
8. Finish with the user's **next 3 steps** in plain language, smallest
   first, and what each one proves.

## Checks in scope
- **Mendserp audit checks:** `h1`, `heading-order`, `word-count`, `schema`, `schema-types`, `llms-txt`, `meta-description`.
- **Manual / external (the audit cannot see these — check or ask, and label
  them as manual in your report):** Featured-snippet ownership, local listing accuracy, spoken-language variants, answer length/clarity, assistant test results per device.

## Report every finding like this
**Problem → Why it matters → Solution (exact code/text) → Steps 1-2-3 →
Verify.** Never hand over a problem without its solution and the exact place
to put it. Worked example for this skill:

- **Problem:** The delivery page buries the fee in paragraph four: '…various charges may apply depending on zone…'
- **Why:** An assistant needs one clear sentence to read; vague text is skipped for a competitor's direct answer.
- **Solution:**
  ```html
  <h2>How much is delivery in Dhamrai?</h2>
  <p>Delivery in Dhamrai costs ৳60 and takes 1–2 days. Cash on delivery is available.</p>
  ```
- **Steps:**
  1. Write the question as the H2, exactly as customers ask it.
  2. Answer in the first sentence with the real price/time; put exceptions after.
  3. Mirror it in FAQ schema only if visible on the page; re-audit and voice-test.
- **Verify:** Audit structure passes and an assistant can read the answer verbatim; prices/dates in answers match the business today.

## Safety
Never stuff unnatural spoken phrases or publish answers the business cannot honour. Being read aloud is never guaranteed.
Fixes are dry-run first (`node scripts/fix.mjs <dir> --base <site-url>` shows
the plan and writes nothing); apply with `--write` only after the user
approves, on a branch where possible, and show the diff. Never invent facts,
reviews, prices, ratings, or credentials — `MANUAL` items need the user's real
content. A score is a checklist result: **never guarantee rankings, traffic,
indexing, citations, or revenue.**
