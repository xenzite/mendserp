# Mendserp specialist agents — 25

Twenty-five specialist agents, each with one job, all built on the same Mendserp
rules: run the audit first, **visual percent summary first**, then every finding
as **Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify**, ending with your
next 3 steps. Honest always — a score is a checklist result, **not a ranking
guarantee**. Only `seo-fixer` edits files, dry-run first, with your approval.

Overlaps are merged on purpose, so there are no filler duplicates: Core Web
Vitals + page speed live in `seo-performance`, hreflang + multilingual in
`seo-international`, canonical strategy in `seo-duplicate-content`, AI citation
in `seo-geo`, robots/sitemap depth in `seo-crawl-indexing`.

## The 25 agents

| Agent | Specialty |
| --- | --- |
| [seo-technical](seo-technical.md) | Crawlability, indexability, canonicals, robots.txt, sitemap, HTTPS |
| [seo-content](seo-content.md) | Search intent, titles, headings, thin content, E-E-A-T |
| [seo-schema](seo-schema.md) | Schema.org JSON-LD selection, validity, rich-result eligibility |
| [seo-geo](seo-geo.md) | AI search (GEO/AEO): llms.txt, AI crawler access, citation readiness |
| [seo-performance](seo-performance.md) | Core Web Vitals, page weight, render-blocking, loading |
| [seo-local](seo-local.md) | Google Business Profile, NAP, LocalBusiness schema, reviews |
| [seo-ecommerce](seo-ecommerce.md) | Product/category SEO, Product schema, facets, stock handling |
| [seo-international](seo-international.md) | hreflang, multilingual structure, language targeting |
| [seo-backlinks](seo-backlinks.md) | Link profile health, honest link earning, toxic-link triage |
| [seo-fixer](seo-fixer.md) | Applies safe deterministic fixes: dry-run → approve → `--write` → re-audit |
| [seo-keyword](seo-keyword.md) | Intent mapping, query clusters, cannibalization, content gaps |
| [seo-competitor](seo-competitor.md) | SERP rival comparison: content, structure, schema, authority gaps |
| [seo-images](seo-images.md) | Alt text, dimensions, formats, compression, image sitemaps |
| [seo-video](seo-video.md) | VideoObject schema, transcripts, thumbnails, video sitemaps |
| [seo-news](seo-news.md) | NewsArticle schema, freshness, author trust, news sitemaps |
| [seo-app-store](seo-app-store.md) | ASO for Play/App Store and Telegram Mini Apps, web-to-app bridge |
| [seo-accessibility](seo-accessibility.md) | Semantic HTML, alt text, contrast, keyboard, ARIA discipline |
| [seo-security](seo-security.md) | HTTPS, security headers, mixed content, hacked-site signs |
| [seo-analytics](seo-analytics.md) | Search Console, Bing Webmaster, IndexNow, GA4, honest baselines |
| [seo-conversion](seo-conversion.md) | Landing-page message match, trust, CTA, form friction |
| [seo-internal-linking](seo-internal-linking.md) | Architecture, hubs, anchors, orphan pages, equity flow |
| [seo-duplicate-content](seo-duplicate-content.md) | Near-duplicates, canonical strategy, parameter URLs, consolidation |
| [seo-redirects](seo-redirects.md) | 301 maps, chains/loops, migrations, 404 handling |
| [seo-mobile](seo-mobile.md) | Mobile-first indexing parity, viewport, tap targets, mobile UX |
| [seo-crawl-indexing](seo-crawl-indexing.md) | Crawl budget, robots per crawler, sitemap quality, coverage triage |

## Install

### Claude Code (project agents)

From your project root, copy the agents into `.claude/agents/`:

```bash
git clone https://github.com/xenzite/mendserp
mkdir -p .claude/agents
cp mendserp/agents/seo-*.md .claude/agents/
```

Then ask Claude Code, for example: *"Use the seo-technical agent to audit my
site"* — or just describe the problem and Claude Code picks the matching
specialist by its description. Verify with `/agents` inside Claude Code.

### Claude Code (personal agents, all projects)

```bash
mkdir -p ~/.claude/agents
cp mendserp/agents/seo-*.md ~/.claude/agents/
```

### Any other AI (Codex, Cursor, Gemini CLI, Copilot, Windsurf)

These tools read `AGENTS.md` / their native instruction file, which already
points at the Mendserp skills and scripts. To use a specialist, paste or
reference the agent file in your prompt, e.g. *"Follow agents/seo-geo.md and
audit https://example.com"*. The agent prompts are plain Markdown and work
with any AI that can run shell commands.

### No AI

The agents are guidance; the engine is the CLI:

```bash
node scripts/audit.mjs https://example.com
node scripts/fix.mjs ./my-site --base https://example.com   # dry-run plan
```

## Safety

- Read-only by default: 24 of 25 agents only inspect and recommend.
- `seo-fixer` dry-runs first, shows the plan/diff, applies only with your
  approval, on a branch, never auto-merges, then re-audits to prove the gain.
- No invented content, no fake reviews/ratings, no ranking guarantees — ever.
