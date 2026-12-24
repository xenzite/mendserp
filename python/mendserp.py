#!/usr/bin/env python3
"""Mendserp — Python edition.

Stdlib-only Python 3.10+ port of Mendserp's core SEO audit: the same check
ids and weights as the Node edition for the core checks, so scores are
comparable. No dependencies, no API keys.

Usage:
    python3 python/mendserp.py <url|file|dir> [--json] [--base https://example.com]

A score is a checklist result, not a ranking guarantee.
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import re
import socket
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

__version__ = "2.0.2"

# Plain-English help for every fix: why it matters, impact, and who does the work.
FIX_HELP = {
    "title": ("The title is the headline search engines and AI assistants show for your page; without one, they guess.", "high", "manual"),
    "meta-description": ("The meta description is your free ad copy in search results; a good one earns the click.", "high", "manual"),
    "canonical": ("A canonical tells search engines which URL is the real one, so duplicate versions do not split your ranking.", "high", "auto"),
    "viewport": ("Without a viewport tag your page renders tiny on phones, and most visitors are on phones.", "high", "auto"),
    "lang": ("The lang attribute helps search engines, screen readers and translators know your page language.", "low", "auto"),
    "open-graph": ("Open Graph tags control how your link looks when shared; missing tags mean ugly, click-killing previews.", "medium", "auto"),
    "twitter-card": ("A Twitter card makes shared links show a rich preview instead of a bare URL.", "low", "auto"),
    "h1": ("One clear h1 tells visitors and search engines exactly what the page is about.", "high", "manual"),
    "image-alt": ("Alt text lets search engines and blind visitors understand your images; it also helps image search.", "medium", "manual"),
    "schema": ("Schema.org data helps search engines and AI assistants understand and cite your content correctly.", "high", "manual"),
    "robots-txt": ("robots.txt tells crawlers what they may index and where your sitemap lives.", "medium", "auto"),
    "sitemap": ("A sitemap helps search engines discover every page, especially new or deep ones.", "high", "auto"),
    "llms-txt": ("llms.txt is a proposed convention some AI tools read; Google has said it does not use it, so it carries low weight here — cheap to add, never a substitute for crawlable content.", "low", "auto"),
    "favicon": ("A favicon makes your site recognisable in tabs, bookmarks and search results.", "low", "manual"),
    "indexable": ("A noindex tag hides this page from search entirely — usually by accident.", "high", "manual"),
    "js-rendering": ("Mendserp reads the served HTML, and so do many crawlers and AI assistants. If your content only appears after JavaScript runs, they may see an empty page even though visitors see a full one.", "high", "manual"),
    "https": ("HTTPS is a ranking signal and a trust signal; browsers warn visitors away from plain HTTP.", "high", "manual"),
}


class _PageParser(HTMLParser):
    """Collect the SEO-relevant pieces of one HTML page."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lang: str | None = None
        self.title_parts: list[str] = []
        self._in_title = False
        self.h1_count = 0
        self.metas: list[dict[str, str]] = []
        self.links: list[dict[str, str]] = []
        self.images_total = 0
        self.images_no_alt = 0
        self.schema_blocks: list[str] = []
        self.script_srcs: list[str] = []
        self.text_parts: list[str] = []
        self._schema_parts: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "html" and self.lang is None:
            self.lang = a.get("lang") or None
        elif tag == "title":
            self._in_title = True
        elif tag == "h1":
            self.h1_count += 1
        elif tag == "meta":
            self.metas.append(a)
        elif tag == "link":
            self.links.append(a)
        elif tag == "img":
            self.images_total += 1
            if not a.get("alt", "").strip():
                self.images_no_alt += 1
        elif tag == "script" and a.get("src"):
            self.script_srcs.append(a["src"])
        elif tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._schema_parts = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        elif tag == "script" and self._schema_parts is not None:
            self.schema_blocks.append("".join(self._schema_parts))
            self._schema_parts = None

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        if self._schema_parts is not None:
            self._schema_parts.append(data)
        elif not self._in_title:
            self.text_parts.append(data)


def parse_html(html: str) -> dict:
    """Parse one HTML document into the fields the checks need."""
    parser = _PageParser()
    parser.feed(html)
    parser.close()

    def meta_by(key: str, value: str) -> str | None:
        for meta in parser.metas:
            if meta.get(key, "").lower() == value:
                return meta.get("content") or None
        return None

    canonical = None
    favicon = False
    for link in parser.links:
        rel = link.get("rel", "").lower()
        if "canonical" in rel and canonical is None:
            canonical = link.get("href") or None
        if "icon" in rel:
            favicon = True

    schema_valid = False
    schema_types: list[str] = []

    def collect_types(node: object) -> None:
        if isinstance(node, dict):
            node_type = node.get("@type")
            if node_type:
                schema_types.extend(node_type if isinstance(node_type, list) else [node_type])
            for value in node.values():
                collect_types(value)
        elif isinstance(node, list):
            for value in node:
                collect_types(value)

    for block in parser.schema_blocks:
        try:
            collect_types(json.loads(block))
            schema_valid = True
        except (ValueError, TypeError):
            continue

    title = " ".join("".join(parser.title_parts).split()) or None
    return {
        "title": title,
        "description": meta_by("name", "description"),
        "viewport": meta_by("name", "viewport"),
        "robots_meta": meta_by("name", "robots"),
        "og_title": meta_by("property", "og:title"),
        "og_description": meta_by("property", "og:description"),
        "og_image": meta_by("property", "og:image"),
        "twitter_card": meta_by("name", "twitter:card"),
        "canonical": canonical,
        "favicon": favicon,
        "lang": parser.lang,
        "h1_count": parser.h1_count,
        "images": parser.images_total,
        "images_no_alt": parser.images_no_alt,
        "schema_count": len(parser.schema_blocks),
        "schema_valid": schema_valid,
        "schema_types": sorted(set(schema_types)),
        "script_srcs": parser.script_srcs,
        "word_count": len(" ".join(parser.text_parts).split()),
        "framework": ("Next.js" if re.search(r"_next/static|__NEXT_DATA__", html, re.I)
                      else "Nuxt" if re.search(r"_nuxt/|__NUXT__", html, re.I)
                      else "Astro" if re.search(r"astro-island|_astro/", html, re.I)
                      else "Angular" if re.search(r"ng-version|<app-root", html, re.I)
                      else "Vite SPA" if re.search(r"/assets/[^\"']+-[\w-]{6,}\.(?:js|mjs)", html, re.I)
                      else None),
        "empty_root": (m.group(1) if (m := re.search(
            r'<(?:div|main)\b[^>]*\bid\s*=\s*["\'](root|app|__next|__nuxt)["\'][^>]*>\s*</(?:div|main)>',
            html, re.I)) else ("app-root" if re.search(r"<app-root\b[^>]*>\s*</app-root>", html, re.I) else None)),
    }


# ---- Problem -> Solution ---------------------------------------------------
# Every failed check carries: problem (with your own values), solution (exact
# copy-paste snippet built from your title/description/URL), steps (numbered,
# beginner plain English), verify, and for auto-fixable checks the exact
# Mendserp fix command. [Brackets] = replace with your own real content.
_HEAD_STEPS = [
    "Open the page file (usually `index.html` or your template/layout file).",
    "Find the closing `</head>` tag and paste the code just above it.",
    "Replace anything in [brackets] with your own real text or URL, then save and deploy.",
]
_BODY_STEPS = [
    "Open the page file (usually `index.html` or your template/layout file).",
    "Paste or edit the code inside `<body>...</body>` where the content belongs.",
    "Replace anything in [brackets] with your own real content, then save and deploy.",
]


def _file_steps(name: str) -> list[str]:
    return [
        f"Create a new file named `{name}` in your site root (the same folder as your home page, so it is served at `/{name}`).",
        "Paste the content above into it exactly as shown.",
        "Replace anything in [brackets], save, and deploy.",
    ]


def _esc_attr(value: str) -> str:
    return value.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")


def solution_for(check: dict, p: dict, url: str | None, target: str | None) -> dict:
    origin = "{0.scheme}://{0.netloc}".format(urlparse(url)) if url else "https://example.com"
    page_url = url or origin + "/"
    title = p["title"] or "[Your Page Title]"
    desc = p["description"] or "[One or two sentences that sell the click: what this page offers and why it is worth visiting.]"
    audit_cmd = f"python3 python/mendserp.py {target or page_url}"
    verify = f"Re-run the audit and check that `{check['id']}` now passes:\n{audit_cmd}"

    def sol(solution: str, lang: str, steps: list[str], verify_text: str = verify) -> dict:
        return {"solution": solution, "solutionLang": lang, "steps": steps, "verify": verify_text}

    cid = check["id"]
    if cid == "title":
        return sol(f"<title>{_esc_attr(title)}</title>", "html", _HEAD_STEPS,
                   f"Open the page, view source (Ctrl+U) and confirm the <title> is there. Then: {verify}")
    if cid == "meta-description":
        return sol(f'<meta name="description" content="{_esc_attr(desc)}">', "html",
                   ["Write 1-2 sentences (50-160 characters) that sell the click — Mendserp will not invent this for you."] + _HEAD_STEPS)
    if cid == "canonical":
        return sol(f'<link rel="canonical" href="{_esc_attr(page_url)}">', "html", _HEAD_STEPS)
    if cid == "viewport":
        return sol('<meta name="viewport" content="width=device-width, initial-scale=1">', "html", _HEAD_STEPS,
                   f"Open the page on a phone (or shrink the browser) — it should fit the screen without zooming. Then: {verify}")
    if cid == "lang":
        return sol('<html lang="en">', "html", [
            "Open the page file and find the opening <html> tag at the very top.",
            'Add lang="en" (or your real language code, e.g. "bn" for Bangla, "es" for Spanish) as shown.',
            "Save and deploy."])
    if cid == "open-graph":
        return sol("\n".join([
            f'<meta property="og:title" content="{_esc_attr(p["og_title"] or title)}">',
            f'<meta property="og:description" content="{_esc_attr(p["og_description"] or desc)}">',
            f'<meta property="og:image" content="{_esc_attr(p["og_image"] or origin + "/[your-share-image-1200x630.jpg]")}">',
            f'<meta property="og:url" content="{_esc_attr(page_url)}">',
            '<meta property="og:type" content="website">']), "html",
            _HEAD_STEPS + ["The og:image must be a real, publicly reachable image URL (1200x630 px works best)."],
            f"Share the link in a chat or use a social preview checker — title, description and image should appear. Then: {verify}")
    if cid == "twitter-card":
        return sol('<meta name="twitter:card" content="summary_large_image">', "html", _HEAD_STEPS)
    if cid == "h1":
        if p["h1_count"] > 1:
            snippet = (f"<!-- You have {p['h1_count']} h1 headings. Keep ONE as the h1 and demote the rest to h2: -->\n"
                       f"<h1>{_esc_attr(title)}</h1>\n<h2>[Second heading]</h2>")
            steps = ["Open the page file and find your headings near the top of <body>.",
                     "Keep the most important heading as <h1> and change every other <h1> to <h2>.",
                     "Save and deploy."]
        else:
            snippet = f"<h1>{_esc_attr(title)}</h1>"
            steps = ["Open the page file and find where the main heading belongs, near the top of <body>.",
                     "Paste the <h1> above and edit the words so it says exactly what this page is about.",
                     "Save and deploy."]
        return sol(snippet, "html", steps)
    if cid == "image-alt":
        return sol('<!-- Give every image alt text that describes it. Example: -->\n'
                   '<img src="[your-image.jpg]" alt="[Describe this image in a few words]">\n'
                   '<!-- Decorative images only: alt="" -->', "html", [
                       f"{p['images_no_alt']} image(s) on this page have no alt text. Open the page file and find each <img> tag.",
                       "Add alt=\"...\" describing that exact image (Mendserp will not invent alt text for you).",
                       "Save and deploy."])
    if cid == "schema":
        schema = {"@context": "https://schema.org", "@graph": [
            {"@type": "WebSite", "name": title, "url": origin + "/"},
            {"@type": "Organization", "name": title, "url": origin + "/"}]}
        snippet = '<script type="application/ld+json">\n' + json.dumps(schema, indent=2) + "\n</script>"
        return sol(snippet, "html",
                   ["This skeleton uses only your existing site name and URL. For richer results, change @type to what the page really is (Article, Product, LocalBusiness, FAQPage...) and add only facts that are true."] + _HEAD_STEPS,
                   f"Paste your page URL into Google's Rich Results Test (search.google.com/test/rich-results) — it should detect the structured data with no errors. Then: {verify}")
    if cid == "robots-txt":
        return sol(f"User-agent: *\nAllow: /\n\nSitemap: {origin}/sitemap.xml", "text", _file_steps("robots.txt"),
                   f"Open {origin}/robots.txt in your browser — you should see the text above. Then: {verify}")
    if cid == "sitemap":
        return sol('<?xml version="1.0" encoding="UTF-8"?>\n'
                   '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                   f"  <url><loc>{origin}/</loc></url>\n"
                   f"  <url><loc>{origin}/[another-page]</loc></url>\n</urlset>", "xml",
                   _file_steps("sitemap.xml") + [
                       "List every important page URL, one <url> block each.",
                       f"Add the line `Sitemap: {origin}/sitemap.xml` to robots.txt, and submit the sitemap in Google Search Console and Bing Webmaster Tools."],
                   f"Open {origin}/sitemap.xml in your browser — it should list your URLs with no XML error. Then: {verify}")
    if cid == "llms-txt":
        return sol(f"# {title}\n\n> {desc}\n\n## Pages\n- [Home]({origin}/)\n- [About]({origin}/[about])",
                   "markdown", _file_steps("llms.txt"),
                   f"Open {origin}/llms.txt in your browser — you should see the text above. Then: {verify}")
    if cid == "favicon":
        return sol("\n".join([
            '<link rel="icon" href="/favicon.ico" sizes="32x32">',
            '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
            '<link rel="apple-touch-icon" href="/apple-touch-icon.png">']), "html",
            ["Put your icon files (favicon.ico, favicon.svg, apple-touch-icon.png 180x180) in your site root."] + _HEAD_STEPS,
            f"Reload the page — your icon should show in the browser tab. Then: {verify}")
    if cid == "indexable":
        return sol('<!-- Remove this line (or the word noindex) so search engines may index the page: -->\n'
                   '<meta name="robots" content="noindex">\n'
                   '<!-- Keep it only on pages that must stay hidden (admin, thank-you pages). -->', "html", [
                       'Open the page file and find <meta name="robots" ...> in <head>.',
                       "Delete the whole line, or remove just the word noindex from its content.",
                       "Save and deploy."],
                   f"View source and confirm noindex is gone. Then request indexing in Google Search Console (URL Inspection > Request Indexing). Also: {verify}")
    if cid == "https":
        return sol("# Your page is served over plain HTTP. Turn on HTTPS at your host, then force it.\n"
                   "# Most hosts (Vercel, Netlify, Cloudflare, cPanel) do this in one click:\n"
                   "#   1. Enable the free SSL/TLS certificate for your domain.\n"
                   '#   2. Turn on "Force HTTPS" / redirect http -> https.\n'
                   f"# Your URL should become: {page_url.replace('http:', 'https:', 1)}", "bash", [
                       "Open your hosting control panel and enable the free SSL certificate (Let's Encrypt) for your domain.",
                       'Turn on the "Force HTTPS" redirect so every http:// visit goes to https://.',
                       "Update any hard-coded http:// links in your pages to https://."],
                   f"Open {page_url.replace('http:', 'https:', 1)} — the browser should show a padlock with no warning. Then: {verify}")
    if cid == "js-rendering":
        fw = p.get("framework") or "your framework"
        fw_steps = {
            "Next.js": ['Avoid "use client" on the whole page; fetch data in a Server Component or generateStaticParams.',
                        "Export metadata (export const metadata / generateMetadata) so title/description/Open Graph are in the served HTML."],
            "Nuxt": ["Keep ssr: true in nuxt.config for public pages.",
                     "Use useSeoMeta()/useHead() so meta renders on the server."],
            "Astro": ["Remove client:only from components hiding the main content.",
                      "Put title/description/Open Graph in the layout <head>."],
            "Angular": ["Enable Angular SSR/prerendering (@angular/ssr) for public routes.",
                        "Set title/meta with the Title and Meta services during server rendering."],
            "Vite SPA": ["Add prerendering/SSG (for example vite-ssg) for public pages, or move them to SSR.",
                         "At minimum put title, description and Open Graph tags directly in index.html."],
        }.get(fw, ["Render the main content on the server (SSR) or at build time (SSG/prerender).",
                   "Put title, description and Open Graph tags in the served HTML, not only in JavaScript."])
        return sol(f"<!-- Evidence: {check['detail']}\n     Detected: {fw}. View-source (Ctrl+U) should show your real heading and text,\n     not just an empty shell like <div id=\"root\"></div>. -->",
                   "html", fw_steps + ["Deploy, then press Ctrl+U: your h1 and main text must be visible in the raw HTML."],
                   f"View-source must show the real content without running JavaScript. Then: {verify}")
    return sol(check["fix"], "text", ["Open the page file.", "Apply the fix above.", "Save and deploy."])


def enrich_issue_guide(issue: dict, page: str | None = None) -> dict:
    """Guarantee Problem/Why/Exact Solution/beginner steps/code/Verify."""
    issue["problem"] = issue.get("problem") or issue.get("message") or issue.get("detail") or issue.get("id", "issue")
    issue["why"] = issue.get("why") or "Fixing this helps search engines and AI assistants understand and trust the page."
    issue["exactSolution"] = issue.get("exactSolution") or issue.get("fix") or "Apply the code example to the affected page."
    code = issue.get("solution") or issue["exactSolution"]
    lang = issue.get("solutionLang") or "text"
    issue["solution"] = code
    issue["solutionLang"] = lang
    issue["codeExample"] = {"language": lang, "code": code}
    steps = list(issue.get("beginnerSteps") or issue.get("steps") or [])
    where = page or issue.get("page") or issue.get("url") or "the affected page"
    prefix = [] if any(s.startswith(f"Open {where} and confirm the evidence:") for s in steps) else [f"Open {where} and confirm the evidence: {issue.get('evidence') or issue['problem']}"]
    if not any("staging" in s.lower() or "backup" in s.lower() for s in steps):
        prefix.append("Work safely: use a branch, staging, draft, or backup before changing the live site.")
    suffix = []
    if not any("deploy" in s.lower() or "publish" in s.lower() for s in steps):
        suffix.append("Save and deploy/publish the change; clear cache if your platform uses one.")
    if not any("Open the live page and confirm" in s for s in steps):
        suffix.append("Open the live page and confirm the change is present.")
    issue["beginnerSteps"] = prefix + steps + suffix
    issue["steps"] = issue["beginnerSteps"]
    verify = issue.get("verify") or "Re-run Mendserp; this check should read pass."
    if "expected" not in verify.lower():
        verify += " Expected result: this issue no longer appears."
    issue["verify"] = verify
    issue["guide"] = {"problem": issue["problem"], "why": issue["why"],
                      "exactSolution": issue["exactSolution"],
                      "beginnerSteps": issue["beginnerSteps"],
                      "codeExample": issue["codeExample"], "verify": verify}
    return issue


def attach_solutions(checks: list[dict], p: dict, url: str | None, target: str | None) -> list[dict]:
    """Attach the complete guide (+ fix command) to failed checks."""
    for check in checks:
        if check["status"] != "fail":
            continue
        why, _impact, effort = FIX_HELP.get(
            check["id"],
            ("Fixing this helps search engines and AI assistants understand your page.", "medium", "manual"))
        check["problem"] = f"{check['id']}: {check['detail']}"
        check["why"] = why
        check.update(solution_for(check, p, url, target))
        if effort == "auto":
            origin = "{0.scheme}://{0.netloc}".format(urlparse(url)) if url else "https://example.com"
            folder = target if target and not re.match(r"https?://", target) else "./your-site-folder"
            check["command"] = (
                f"node scripts/fix.mjs {folder} --base {origin}          # dry-run: shows the plan, writes nothing\n"
                f"node scripts/fix.mjs {folder} --base {origin} --write  # apply after you approve the plan")
        enrich_issue_guide(check, url or target)
    return checks



CRITICAL_CHECKS = ("indexable", "robots-crawlers")
CRITICAL_SCORE_CAP = 49  # a critical failure can hide a page from search entirely


def _check(check_id: str, weight: int, passed: bool, detail: str, fix: str) -> dict:
    return {
        "id": check_id,
        "weight": weight,
        "severity": "critical" if check_id in CRITICAL_CHECKS else "high" if weight >= 6 else "medium" if weight >= 3 else "low",
        "status": "pass" if passed else "fail",
        "detail": detail,
        "fix": fix,
    }


def audit_html(
    html: str,
    *,
    robots_txt: str | None = None,
    sitemap: str | None = None,
    llms_txt: str | None = None,
    url: str | None = None,
    target: str | None = None,
) -> dict:
    """Run the core checks on one page. Same ids/weights as the Node edition."""
    p = parse_html(html)
    checks: list[dict] = []
    checks.append(_check("title", 8, bool(p["title"]),
                         f'"{p["title"]}"' if p["title"] else "missing",
                         "Write a unique, descriptive title."))
    checks.append(_check("meta-description", 8, bool(p["description"]),
                         "present" if p["description"] else "missing",
                         "Write a meta description that sells the click."))
    checks.append(_check("canonical", 7, bool(p["canonical"]),
                         p["canonical"] or "missing",
                         "Add a canonical link to the preferred URL."))
    checks.append(_check("viewport", 5, bool(p["viewport"]),
                         p["viewport"] or "missing",
                         "Add a responsive viewport meta tag."))
    checks.append(_check("lang", 2, bool(p["lang"]),
                         p["lang"] or "missing",
                         'Set <html lang="...">.'))
    og_parts = [name for name, value in
                (("title", p["og_title"]), ("description", p["og_description"]), ("image", p["og_image"]))
                if value]
    checks.append(_check("open-graph", 5, len(og_parts) == 3,
                         ", ".join(og_parts) or "missing",
                         "Add og:title, og:description and og:image."))
    checks.append(_check("twitter-card", 1, bool(p["twitter_card"]),
                         p["twitter_card"] or "missing",
                         "Add twitter:card meta."))
    checks.append(_check("h1", 6, p["h1_count"] == 1,
                         f'{p["h1_count"]} h1',
                         "Use exactly one descriptive h1."))
    checks.append(_check("image-alt", 5, p["images_no_alt"] == 0,
                         f'{p["images_no_alt"]}/{p["images"]} images missing alt',
                         "Add meaningful alt text to every image."))
    if p["schema_valid"]:
        schema_detail = ", ".join(p["schema_types"]) or "valid JSON-LD"
    elif p["schema_count"]:
        schema_detail = "invalid JSON-LD"
    else:
        schema_detail = "missing"
    checks.append(_check("schema", 6, p["schema_valid"], schema_detail,
                         "Add valid Schema.org JSON-LD."))
    checks.append(_check("robots-txt", 4, robots_txt is not None,
                         "present" if robots_txt is not None else "missing",
                         "Add robots.txt (allow crawling, point to sitemap)."))
    checks.append(_check("sitemap", 6, sitemap is not None,
                         "present" if sitemap is not None else "missing",
                         "Add sitemap.xml and reference it in robots.txt."))
    checks.append(_check("llms-txt", 1, llms_txt is not None,
                         "present" if llms_txt is not None else "missing",
                         "Add llms.txt (a proposed convention some AI tools read; Google does not use it — low weight, cheap to add)."))
    checks.append(_check("favicon", 1, p["favicon"],
                         "present" if p["favicon"] else "missing",
                         "Add a favicon."))
    noindex = bool(re.search(r"noindex", p["robots_meta"] or "", re.IGNORECASE))
    checks.append(_check("indexable", 10, not noindex,
                         p["robots_meta"] or "indexable",
                         "Remove noindex if this page should rank."))
    if url:
        checks.append(_check("https", 6, url.startswith("https://"), url,
                             "Serve the site over HTTPS."))

    shell = p["word_count"] < 50 and bool(p["script_srcs"]) and bool(p["empty_root"] or p["framework"])
    js_detail = (f"served HTML has only {p['word_count']} words, an empty "
                 f"{'#'+p['empty_root'] if p['empty_root'] else 'app'} shell and {len(p['script_srcs'])} script(s)"
                 f"{' (e.g. '+p['script_srcs'][0]+')' if p['script_srcs'] else ''} — content appears to render only with JavaScript"
                 if shell else f"served HTML contains {p['word_count']} words of real content")
    checks.append(_check("js-rendering", 6, not shell, js_detail,
                         "Server-render or prerender the main content so the served HTML contains real text, title and meta — not only a JavaScript shell."))
    for c in checks:
        c["evidence"] = f"{url or target or 'page'} — observed: {c['detail']}"
    attach_solutions(checks, p, url, target)
    total = sum(c["weight"] for c in checks)
    got = sum(c["weight"] for c in checks if c["status"] == "pass")
    top_fixes = []
    for check in sorted((c for c in checks if c["status"] == "fail"),
                        key=lambda c: -c["weight"])[:10]:
        why, impact, effort = FIX_HELP.get(
            check["id"],
            ("Fixing this helps search engines and AI assistants understand your page.", "medium", "manual"),
        )
        top_fixes.append({**check, "why": why, "impact": impact, "effort": effort})
    return {
        "deepValidation": {
            "robots": parse_robots(robots_txt),
            "sitemap": validate_sitemap(sitemap, origin=("{0.scheme}://{0.netloc}".format(urlparse(url)) if url else None)),
            "schema": validate_schema(html, url),
        },
        "score": min(round(got / total * 100) if total else 0,
                     CRITICAL_SCORE_CAP if any(c["status"] == "fail" and c["severity"] == "critical" for c in checks) else 100),
        "critical": [c for c in checks if c["status"] == "fail" and c["severity"] == "critical"],
        "parsed": p,
        "checks": checks,
        "topFixes": top_fixes,
    }


# ---- SSRF guard + deep validation (v0.9, mirrors the Node crawler) -------
# Auditing a URL must never probe the machine Mendserp runs on: http/https
# only, no embedded credentials, no localhost/private/loopback/link-local/
# multicast/reserved/metadata addresses — including hostnames resolving to
# them, and every redirect hop. Responses are time- and size-capped.
# allow_private exists only for your OWN local dev server.
_METADATA_HOSTS = {"metadata.google.internal", "metadata", "instance-data", "instance-data-compute"}


def is_private_ip(value: str) -> bool:
    try:
        ip = ipaddress.ip_address(str(value).strip().strip("[]").split("%")[0])
    except ValueError:
        return True  # unparseable = not provably public
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return not ip.is_global


class SsrfBlockedError(ValueError):
    pass


def assert_public_url(url: str, *, allow_private: bool = False, resolver=None) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — scheme {parsed.scheme} is not http/https")
    if parsed.username or parsed.password:
        raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — URLs with embedded credentials are refused")
    if allow_private:
        return url
    host = (parsed.hostname or "").lower().rstrip(".")
    if host == "localhost" or host.endswith(".localhost") or host in _METADATA_HOSTS:
        raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — host {host} is local/metadata")
    try:
        ipaddress.ip_address(host)
        if is_private_ip(host):
            raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — {host} is a private/reserved address")
        return url
    except ValueError as exc:
        if isinstance(exc, SsrfBlockedError):
            raise
    resolve = resolver or (lambda h: sorted({info[4][0] for info in socket.getaddrinfo(h, None)}))
    try:
        addresses = resolve(host)
    except OSError as exc:
        raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — DNS lookup failed for {host} ({exc})") from exc
    if not addresses:
        raise SsrfBlockedError(f"Blocked by SSRF guard: {url} — DNS returned no addresses for {host}")
    for address in addresses:
        if is_private_ip(address):
            raise SsrfBlockedError(
                f"Blocked by SSRF guard: {url} — {host} resolves to private/reserved address {address}")
    return url


def parse_robots(txt: str | None) -> dict:
    """Parse robots.txt into groups/sitemaps with malformed-line issues."""
    groups: list[dict] = []
    sitemaps: list[str] = []
    issues: list[dict] = []
    if txt is None:
        return {"present": False, "groups": groups, "sitemaps": sitemaps,
                "issues": [enrich_issue_guide({"id": "robots-issue", "severity": "medium", "page": "robots.txt", "message": "robots.txt is missing (404 or unreachable)", "why": "robots.txt tells crawlers what they may index and where the sitemap lives.", "fix": "Create robots.txt in the site root.", "solution": "User-agent: *\nAllow: /\n\nSitemap: https://[your-domain]/sitemap.xml", "solutionLang": "text", "steps": ["Create robots.txt in the site root.", "Replace [your-domain].", "Deploy."], "verify": "Open /robots.txt and re-run Mendserp."})]}
    agents: list[str] = []
    rules: list[dict] = []
    crawl_delay = None
    seen_rule = False

    def flush() -> None:
        nonlocal agents, rules, crawl_delay, seen_rule
        if agents:
            groups.append({"agents": agents, "rules": rules, "crawlDelay": crawl_delay})
        agents, rules, crawl_delay, seen_rule = [], [], None, False

    for i, raw in enumerate(txt.splitlines(), 1):
        line = raw.split("#")[0].strip()
        if not line:
            continue
        m = re.match(r"^([a-z][a-z-]*)\s*:\s*(.*)$", line, re.I)
        if not m:
            issues.append({"severity": "medium",
                           "message": f'robots.txt line {i} is not "field: value": "{raw.strip()[:80]}"'})
            continue
        key, val = m.group(1).lower(), m.group(2).strip()
        if key == "user-agent":
            if seen_rule:
                flush()
            agents.append(val.lower())
        elif key in ("disallow", "allow"):
            seen_rule = True
            if val and not val.startswith(("/", "*")):
                issues.append({"severity": "medium",
                               "message": f'robots.txt line {i}: {key} path "{val}" does not start with /'})
            rules.append({"type": key, "path": val})
        elif key == "crawl-delay":
            seen_rule = True
            try:
                crawl_delay = float(val)
            except ValueError:
                issues.append({"severity": "low",
                               "message": f'robots.txt line {i}: Crawl-delay "{val}" is not a number of seconds'})
        elif key == "sitemap":
            if not re.match(r"https?://", val, re.I):
                issues.append({"severity": "high",
                               "message": f'robots.txt line {i}: Sitemap "{val}" is not an absolute URL'})
            else:
                sitemaps.append(val)
        elif key in ("host", "clean-param"):
            pass  # Yandex extensions
        else:
            issues.append({"severity": "low",
                           "message": f'robots.txt line {i}: unknown field "{key}" (most crawlers ignore it)'})
    flush()
    for n, i in enumerate(issues):
        i.setdefault("id", f"robots-issue-{n + 1}"); i.setdefault("page", "robots.txt")
        i.setdefault("why", "Malformed or blocking robots rules are ignored or stop indexing.")
        i.setdefault("fix", "Fix the exact robots.txt line named in the evidence.")
        i.setdefault("solution", "User-agent: *\nAllow: /\n\nSitemap: https://[your-domain]/sitemap.xml")
        i.setdefault("steps", ["Open robots.txt.", "Fix the named line.", "Deploy."])
        i.setdefault("verify", "Open /robots.txt and re-run Mendserp.")
        enrich_issue_guide(i, "robots.txt")
    return {"present": True, "groups": groups, "sitemaps": sitemaps, "issues": issues}


def robots_allows(parsed: dict, url: str, agent: str = "mendserp") -> dict:
    """Longest matching rule wins; Allow wins ties."""
    if not parsed.get("present"):
        return {"allowed": True, "rule": None}
    parts = urlparse(url)
    path = parts.path + (("?" + parts.query) if parts.query else "")
    token = agent.lower()
    group = next((g for g in parsed["groups"] if token in g["agents"]), None) \
        or next((g for g in parsed["groups"] if "*" in g["agents"]), None)
    if not group:
        return {"allowed": True, "rule": None}
    best = None
    for rule in group["rules"]:
        rule_path = rule["path"]
        if not rule_path:
            continue
        anchored = rule_path.endswith("$")
        pattern = re.escape(rule_path[:-1] if anchored else rule_path).replace(r"\*", ".*")
        if re.match("^" + pattern + ("$" if anchored else ""), path):
            if best is None or len(rule_path) > len(best["path"]) \
                    or (len(rule_path) == len(best["path"]) and rule["type"] == "allow"):
                best = rule
    if best is None:
        return {"allowed": True, "rule": None, "crawlDelay": group.get("crawlDelay")}
    return {"allowed": best["type"] == "allow",
            "rule": f"{best['type'].capitalize()}: {best['path']}",
            "crawlDelay": group.get("crawlDelay")}


_CHANGEFREQ = {"always", "hourly", "daily", "weekly", "monthly", "yearly", "never"}


def validate_sitemap(xml: str | None, *, origin: str | None = None) -> dict:
    """Deep sitemap validation: kind, entries, duplicates, lastmod, etc."""
    issues: list[dict] = []
    if not xml:
        return {"kind": None, "entries": [],
                "issues": [{"severity": "medium", "message": "sitemap is empty or unreachable"}]}
    is_index = bool(re.search(r"<sitemapindex[\s>]", xml, re.I))
    is_urlset = bool(re.search(r"<urlset[\s>]", xml, re.I))
    if not is_index and not is_urlset:
        issues.append({"severity": "high",
                       "message": "sitemap has neither <urlset> nor <sitemapindex> — crawlers will reject it"})
    entries = []
    block_re = r"<sitemap>([\s\S]*?)</sitemap>" if is_index else r"<url>([\s\S]*?)</url>"
    for block in re.findall(block_re, xml, re.I):
        entry = {}
        for name in ("loc", "lastmod", "changefreq", "priority"):
            m = re.search(rf"<{name}>\s*([^<]*?)\s*</{name}>", block, re.I)
            entry[name] = m.group(1).strip() if m else None
        entries.append(entry)
    if (is_index or is_urlset) and not entries:
        issues.append({"severity": "high", "message": "sitemap contains no entries"})
    if len(entries) > 50000:
        issues.append({"severity": "high",
                       "message": f"sitemap has {len(entries)} entries — over the 50,000 URL limit per file"})
    seen: set[str] = set()
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    for entry in entries:
        loc = entry["loc"]
        if not loc:
            issues.append({"severity": "high", "message": "sitemap entry without <loc>"})
            continue
        if not re.match(r"https?://", loc, re.I):
            issues.append({"severity": "high", "url": loc,
                           "message": f"sitemap <loc> is not an absolute URL: {loc}"})
            continue
        if loc in seen:
            issues.append({"severity": "medium", "url": loc, "message": f"duplicate sitemap entry: {loc}"})
        seen.add(loc)
        if origin and urlparse(loc).netloc != urlparse(origin).netloc:
            issues.append({"severity": "medium", "url": loc,
                           "message": f"sitemap entry is on a different host: {loc}"})
        if loc.startswith("http://"):
            issues.append({"severity": "medium", "url": loc,
                           "message": f"sitemap entry uses http:// (use the https canonical): {loc}"})
        if entry["lastmod"]:
            try:
                when = datetime.fromisoformat(entry["lastmod"].replace("Z", "+00:00"))
                if when.tzinfo is None:
                    when = when.replace(tzinfo=timezone.utc)
                if when > now:
                    issues.append({"severity": "medium", "url": loc,
                                   "message": f"sitemap lastmod {entry['lastmod']} is in the future for {loc}"})
            except ValueError:
                issues.append({"severity": "medium", "url": loc,
                               "message": f'sitemap lastmod "{entry["lastmod"]}" is not a valid date for {loc}'})
        if entry["changefreq"] and entry["changefreq"].lower() not in _CHANGEFREQ:
            issues.append({"severity": "low", "url": loc,
                           "message": f'sitemap changefreq "{entry["changefreq"]}" is invalid for {loc}'})
        if entry["priority"]:
            try:
                priority = float(entry["priority"])
                if not 0 <= priority <= 1:
                    raise ValueError
            except ValueError:
                issues.append({"severity": "low", "url": loc,
                               "message": f'sitemap priority "{entry["priority"]}" is outside 0.0-1.0 for {loc}'})
    return {"kind": "index" if is_index else "urlset" if is_urlset else None,
            "entries": entries, "issues": issues}


SCHEMA_REQUIRED = {
    "Article": ["headline", "author", "datePublished"],
    "NewsArticle": ["headline", "author", "datePublished", "image"],
    "BlogPosting": ["headline", "author", "datePublished"],
    "Product": ["name"], "LocalBusiness": ["name", "address"],
    "Organization": ["name", "url"], "WebSite": ["name", "url"],
    "Person": ["name"], "BreadcrumbList": ["itemListElement"],
    "FAQPage": ["mainEntity"],
    "VideoObject": ["name", "description", "thumbnailUrl", "uploadDate"],
    "Event": ["name", "startDate", "location"],
    "Recipe": ["name", "image", "recipeIngredient", "recipeInstructions"],
    "JobPosting": ["title", "description", "datePosted", "hiringOrganization", "jobLocation"],
    "Review": ["itemReviewed", "reviewRating", "author"],
    "AggregateRating": ["ratingValue", "reviewCount"],
}
SCHEMA_DEPRECATED = {
    "HowTo": "Google removed HowTo rich results (2023)",
    "FAQPage": "Google shows FAQ rich results only for well-known authoritative government/health sites since 2023",
    "SpecialAnnouncement": "deprecated — no longer supported for rich results",
    "ClaimReview": "fact-check rich results were retired by Google (2025)",
}
_RICH_TYPES = {"Article", "NewsArticle", "BlogPosting", "Product", "LocalBusiness",
               "BreadcrumbList", "VideoObject", "Event", "Recipe", "JobPosting", "Review"}


def validate_schema(html: str, url: str | None = None) -> dict:
    """Required fields per @type, deprecated types, rich-result eligibility
    (eligibility is not a guarantee of a rich result)."""
    issues: list[dict] = []
    entities: list[dict] = []
    blocks = re.findall(r'<script[^>]+application/ld\+json[^>]*>([\s\S]*?)</script>', html or "", re.I)

    def walk(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                walk(item)
            return
        if not isinstance(node, dict):
            return
        types = node.get("@type") or []
        for type_name in types if isinstance(types, list) else [types]:
            missing = [f for f in SCHEMA_REQUIRED.get(type_name, [])
                       if node.get(f) in (None, "", [])]
            if type_name == "Product" and not (node.get("offers") or node.get("review")
                                               or node.get("aggregateRating")):
                missing.append("offers (or review/aggregateRating)")
            if type_name == "Product" and node.get("offers"):
                offers = node["offers"][0] if isinstance(node["offers"], list) else node["offers"]
                if isinstance(offers, dict):
                    missing += [f"offers.{f}" for f in ("price", "priceCurrency")
                                if offers.get(f) is None]
            entities.append({"type": type_name, "missing": missing,
                             "deprecated": SCHEMA_DEPRECATED.get(type_name),
                             "richEligible": type_name in _RICH_TYPES and not missing})
            if missing:
                issues.append({"severity": "medium", "url": url,
                               "message": f"{type_name} schema on {url or 'page'} is missing required "
                                          f"field(s): {', '.join(missing)} — not eligible for its rich "
                                          "result until added (true facts only)"})
            if type_name in SCHEMA_DEPRECATED:
                issues.append({"severity": "low", "url": url,
                               "message": f"{type_name} schema on {url or 'page'}: {SCHEMA_DEPRECATED[type_name]}"})
        for key, value in node.items():
            if key != "@type":
                walk(value)

    for i, block in enumerate(blocks, 1):
        try:
            data = json.loads(block)
        except ValueError:
            issues.append({"severity": "high", "url": url,
                           "message": f"JSON-LD block {i} on {url or 'page'} is invalid JSON"})
            continue
        if isinstance(data, dict):
            if "schema.org" not in str(data.get("@context", "")):
                issues.append({"severity": "medium", "url": url,
                               "message": f'JSON-LD block {i} on {url or "page"} has no '
                                          '"@context": "https://schema.org"'})
            if not data.get("@type") and not data.get("@graph"):
                issues.append({"severity": "medium", "url": url,
                               "message": f"JSON-LD block {i} on {url or 'page'} has no @type (and no @graph)"})
        walk(data)
    for n, i in enumerate(issues):
        i.setdefault("id", f"schema-issue-{n + 1}"); i.setdefault("page", i.get("url") or url or "page")
        i.setdefault("why", "Incomplete structured data is ignored for rich results and AI answers.")
        i.setdefault("fix", "Add only true required fields or remove the unsupported type.")
        i.setdefault("solution", '<script type="application/ld+json">{"@context":"https://schema.org","@type":"[RealType]","name":"[real name]"}</script>')
        i.setdefault("solutionLang", "html")
        i.setdefault("steps", ["Open the JSON-LD block.", "Fix the named field with true data.", "Validate and deploy."])
        i.setdefault("verify", "Use Rich Results Test, then re-run Mendserp.")
        enrich_issue_guide(i, i["page"])
    return {"blocks": len(blocks), "entities": entities, "issues": issues,
            "richEligible": [e["type"] for e in entities if e["richEligible"]]}


class _GuardedRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Re-check every redirect hop against the SSRF guard."""

    def __init__(self, allow_private: bool = False) -> None:
        super().__init__()
        self.allow_private = allow_private
        self.hops = 0

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        self.hops += 1
        if self.hops > 10:
            raise urllib.error.URLError("Too many redirects (>10)")
        assert_public_url(newurl, allow_private=self.allow_private)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _fetch_text(url: str, *, allow_private: bool = False, timeout: float = 10,
                max_bytes: int = 2 * 1024 * 1024) -> str | None:
    try:
        assert_public_url(url, allow_private=allow_private)
    except SsrfBlockedError:
        return None
    request = urllib.request.Request(
        url, headers={"User-Agent": f"Mendserp/{__version__} (+https://github.com/xenzite/mendserp)",
                      "Accept-Encoding": "identity"})
    opener = urllib.request.build_opener(_GuardedRedirectHandler(allow_private))
    try:
        with opener.open(request, timeout=timeout) as response:
            if response.status != 200:
                return None
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read(max_bytes).decode(charset, errors="replace")
    except (urllib.error.URLError, OSError, ValueError):
        return None


def load_target(target: str, *, allow_private: bool = False) -> dict:
    """Load a URL, HTML file or site folder, plus robots/sitemap/llms if present."""
    if re.match(r"https?://", target):
        try:
            assert_public_url(target, allow_private=allow_private)
        except SsrfBlockedError as exc:
            raise SystemExit(f"{exc} (use --allow-private only for your own local dev server)") from exc
        html = _fetch_text(target, allow_private=allow_private)
        if html is None:
            raise SystemExit(f"Could not fetch {target}")
        origin = "{0.scheme}://{0.netloc}".format(urlparse(target))
        return {
            "html": html,
            "url": target,
            "robots_txt": _fetch_text(urljoin(origin + "/", "robots.txt"), allow_private=allow_private),
            "sitemap": _fetch_text(urljoin(origin + "/", "sitemap.xml"), allow_private=allow_private),
            "llms_txt": _fetch_text(urljoin(origin + "/", "llms.txt"), allow_private=allow_private),
        }
    path = Path(target)
    if not path.exists():
        raise SystemExit(f"Not found: {target}")
    directory = path if path.is_dir() else path.parent
    page = path / "index.html" if path.is_dir() else path
    if not page.is_file():
        raise SystemExit(f"No index.html in {target}")

    def grab(name: str) -> str | None:
        candidate = directory / name
        return candidate.read_text(encoding="utf-8", errors="replace") if candidate.is_file() else None

    return {
        "html": page.read_text(encoding="utf-8", errors="replace"),
        "url": None,
        "robots_txt": grab("robots.txt"),
        "sitemap": grab("sitemap.xml"),
        "llms_txt": grab("llms.txt"),
    }


def progress_bar(pct: int | None, width: int = 20) -> str:
    """Visual percentage bar: ████████░░░░░░░░░░░░ 42%"""
    if pct is None:
        return "░" * width + "  —"
    filled = max(0, min(width, round(pct / 100 * width)))
    return "█" * filled + "░" * (width - filled) + f" {pct}%"


def _solution_block(c: dict, indent: str = "   ") -> str:
    if not c.get("solution"):
        return ""
    enrich_issue_guide(c)
    steps = "\n".join(f"{indent}{i}. {step}" for i, step in enumerate(c["beginnerSteps"], 1))
    block = (f"\n{indent}- **Problem:** {c['problem']}"
             + (f"\n{indent}- **Evidence:** {c['evidence']}" if c.get("evidence") else "")
             + f"\n{indent}- **Why:** {c['why']}"
             + f"\n{indent}- **Exact Solution:** {c['exactSolution']}"
             + f"\n{indent}- **Code example:**\n\n```{c['codeExample']['language']}\n{c['codeExample']['code']}\n```"
             + f"\n{indent}- **A-to-Z beginner steps:**\n{steps}")
    if c.get("command"):
        block += (f"\n{indent}- **Or let Mendserp apply it** (dry-run first, approve, then --write):"
                  f"\n\n```bash\n{c['command']}\n```")
    block += f"\n{indent}- **Verify:** {c['verify']}"
    return block


def render_report(result: dict, target: str) -> str:
    rows = "\n".join(
        f"| {'✅' if c['status'] == 'pass' else '❌'} | {c['id']} | {c['detail']} |"
        for c in result["checks"]
    )
    if result["topFixes"]:
        fixes = "\n".join(
            f"{i}. **{c['id']}** — {c['fix']}\n"
            f"   - Impact: **{c['impact']}** · Effort: "
            f"**{'auto (Mendserp can fix it)' if c['effort'] == 'auto' else 'manual (needs your content)'}**"
            + _solution_block(c)
            for i, c in enumerate(result["topFixes"], 1)
        )
        steps = "\n".join(
            f"{i}. {'Let Mendserp fix' if c['effort'] == 'auto' else 'Fix'} **{c['id']}** — {c['fix']}"
            for i, c in enumerate(result["topFixes"][:3], 1)
        )
    else:
        fixes = "Nothing to fix. 🎉"
        steps = "1. Nothing urgent — re-run Mendserp after your next content change to keep it that way."
    failed = [c for c in result["checks"] if c["status"] == "fail"]
    problem_solution = ""
    if failed:
        items = [f"### ❌ {c['id']}{_solution_block(c, indent='')}" for c in failed]
        problem_solution = "## Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify (every failed check)\n\n" + "\n\n".join(items) + "\n\n"
    deep = result.get("deepValidation") or {}
    deep_issues = [i for part in ("robots", "sitemap", "schema")
                   for i in (deep.get(part) or {}).get("issues", [])]
    deep_section = ""
    if deep:
        lines = "\n\n".join(f"### [{i['severity']}] {i.get('id', 'deep-issue')}{_solution_block(enrich_issue_guide(i), indent='')}" for i in deep_issues) \
            or "- No deep-validation issues: robots.txt, sitemap and schema parse cleanly."
        eligible = ", ".join((deep.get("schema") or {}).get("richEligible", [])) or "none"
        deep_section = (f"## Deep validation (robots / sitemap / schema)\n\n{lines}\n\n"
                        f"Rich-result eligible types (eligibility is not a guarantee): {eligible}\n\n")
    return (
        "# Mendserp SEO report\n\n"
        f"Target: `{target}`  \n**Score: {result['score']}/100**\n\n"
        f"## Visual summary\n\n```text\nOverall score  {progress_bar(result['score'])}\n```\n\n"
        + (("## 🔴 Critical warnings — fix these first\n\n"
            + "\n".join(f"- **{c['id']}**: {c['detail']}\n  - **Evidence:** {c.get('evidence', c['detail'])}" for c in result.get("critical", []))
            + "\n\n_These can hide your pages from search entirely, whatever the score says._\n\n")
           if result.get("critical") else "")
        + f"| | Check | Detail |\n|---|---|---|\n{rows}\n\n"
        f"## Top fixes\n{fixes}\n\n"
        f"{deep_section}"
        f"{problem_solution}"
        f"## Your next 3 steps\n{steps}\n\n"
        "_Generated by Mendserp (Python edition). A score is a checklist result, not a ranking guarantee._\n"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="mendserp.py",
        description="Mendserp core SEO audit (Python edition, stdlib only).",
    )
    parser.add_argument("target", help="URL, HTML file, or site folder")
    parser.add_argument("--json", action="store_true", help="structured output for agents and scripts")
    parser.add_argument("--base", default=None, help="site base URL, e.g. https://example.com (enables the HTTPS check for local files)")
    parser.add_argument("--out", default=None, help="write the Markdown report to this file")
    parser.add_argument("--allow-private", action="store_true",
                        help="allow private/localhost URLs (SSRF guard off) — only for your own local dev server")
    parser.add_argument("--version", action="version", version=f"Mendserp {__version__} (Python edition)")
    args = parser.parse_args(argv)

    data = load_target(args.target, allow_private=args.allow_private)
    url = data["url"] or (args.base.rstrip("/") + "/" if args.base else None)
    result = audit_html(
        data["html"],
        robots_txt=data["robots_txt"],
        sitemap=data["sitemap"],
        llms_txt=data["llms_txt"],
        url=url,
        target=args.target,
    )
    if args.json:
        print(json.dumps({"target": args.target, **result}, indent=2, ensure_ascii=False))
        return 0
    report = render_report(result, args.target)
    if args.out:
        Path(args.out).write_text(report, encoding="utf-8")
        print(f"Score {result['score']}/100 — report written to {args.out}")
    else:
        print(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
