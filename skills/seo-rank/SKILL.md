---
name: seo-rank
description: Ranking plan for every search engine (Google, Bing, Yahoo, DuckDuckGo, Brave, Ecosia, Yandex, Baidu) and AI answers (ChatGPT, Perplexity, Gemini, Copilot). Use when the user wants to rank higher / reach page one / get more search traffic.
---
# Rank higher — on every engine, honestly

1. Audit first: `node scripts/audit.mjs <url|dir> --base <site-url>`. Read the
   **Ranking readiness** scores (Technical / Content / Authority / AI-search)
   and the **per-engine readiness** table. Fix blockers in that order:
   robots-crawlers, indexable, canonical, sitemap, then content.
   Present the **visual percent summary first**, before any detail: overall score, Technical/Content/Authority/AI-search and per-engine readiness as percentage bars (e.g. `Technical ███████████░░░░░░░░░ 53%`), copied from the report's Visual summary. Then explain each failed check as **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**, using the report's copy-paste snippet and numbered steps.
2. Follow `docs/RANKING-PLAYBOOK.md` step by step: keyword intent (one page
   per intent), title/meta, content depth + E-E-A-T, internal linking, image
   SEO, Core Web Vitals, mobile, schema.
3. Submission checklist (free, once): Google Search Console, Bing Webmaster
   (covers Yahoo, DuckDuckGo, Ecosia, Copilot), Yandex Webmaster, Baidu
   Ziyuan if China matters; submit `sitemap.xml` in each; set up IndexNow
   for Bing + Yandex. Brave has no console — allow Bravebot and earn links.
4. robots.txt: never block Googlebot/Bingbot/YandexBot/Baiduspider. AI
   crawlers (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, CCBot,
   Google-Extended) are the owner's choice — recommend allowing them for
   AI-answer visibility, explain the trade-off, let the owner decide.
5. Multilingual? hreflang alternates with return links + correct `lang`;
   Yandex/Baidu need explicit language/region signals.
6. Authority is earned, not installed: digital PR, real directories
   (Google Business Profile, Bing Places), partners, reviews, helpful
   community answers. Never suggest bought links.
7. Give the user the 30-60-90 day plan from the playbook, tailored to their
   weakest readiness area, and re-audit after fixes to prove progress.

Never guarantee a #1 ranking, traffic, or AI citations on any engine.
Never recommend keyword stuffing, cloaking, bought links, fake reviews or
fake schema. Say plainly that rankings depend on content, authority and
competition — Mendserp removes blockers and proves the checklist is done.
