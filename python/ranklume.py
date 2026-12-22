#!/usr/bin/env python3
"""Ranklume — Python edition.

Stdlib-only Python 3.10+ port of Ranklume's core SEO audit: the same check
ids and weights as the Node edition for the core checks, so scores are
comparable. No dependencies, no API keys.

Usage:
    python3 python/ranklume.py <url|file|dir> [--json] [--base https://example.com]

A score is a checklist result, not a ranking guarantee.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

__version__ = "0.4.0"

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
    "llms-txt": ("llms.txt helps AI assistants discover and cite your key pages — the AI-search equivalent of a sitemap.", "medium", "auto"),
    "favicon": ("A favicon makes your site recognisable in tabs, bookmarks and search results.", "low", "manual"),
    "indexable": ("A noindex tag hides this page from search entirely — usually by accident.", "high", "manual"),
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
    }


def _check(check_id: str, weight: int, passed: bool, detail: str, fix: str) -> dict:
    return {
        "id": check_id,
        "weight": weight,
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
    checks.append(_check("canonical", 6, bool(p["canonical"]),
                         p["canonical"] or "missing",
                         "Add a canonical link to the preferred URL."))
    checks.append(_check("viewport", 4, bool(p["viewport"]),
                         p["viewport"] or "missing",
                         "Add a responsive viewport meta tag."))
    checks.append(_check("lang", 3, bool(p["lang"]),
                         p["lang"] or "missing",
                         'Set <html lang="...">.'))
    og_parts = [name for name, value in
                (("title", p["og_title"]), ("description", p["og_description"]), ("image", p["og_image"]))
                if value]
    checks.append(_check("open-graph", 7, len(og_parts) == 3,
                         ", ".join(og_parts) or "missing",
                         "Add og:title, og:description and og:image."))
    checks.append(_check("twitter-card", 2, bool(p["twitter_card"]),
                         p["twitter_card"] or "missing",
                         "Add twitter:card meta."))
    checks.append(_check("h1", 7, p["h1_count"] == 1,
                         f'{p["h1_count"]} h1',
                         "Use exactly one descriptive h1."))
    checks.append(_check("image-alt", 6, p["images_no_alt"] == 0,
                         f'{p["images_no_alt"]}/{p["images"]} images missing alt',
                         "Add meaningful alt text to every image."))
    if p["schema_valid"]:
        schema_detail = ", ".join(p["schema_types"]) or "valid JSON-LD"
    elif p["schema_count"]:
        schema_detail = "invalid JSON-LD"
    else:
        schema_detail = "missing"
    checks.append(_check("schema", 8, p["schema_valid"], schema_detail,
                         "Add valid Schema.org JSON-LD."))
    checks.append(_check("robots-txt", 6, robots_txt is not None,
                         "present" if robots_txt is not None else "missing",
                         "Add robots.txt (allow crawling, point to sitemap)."))
    checks.append(_check("sitemap", 6, sitemap is not None,
                         "present" if sitemap is not None else "missing",
                         "Add sitemap.xml and reference it in robots.txt."))
    checks.append(_check("llms-txt", 5, llms_txt is not None,
                         "present" if llms_txt is not None else "missing",
                         "Add llms.txt so AI search can understand the site."))
    checks.append(_check("favicon", 2, p["favicon"],
                         "present" if p["favicon"] else "missing",
                         "Add a favicon."))
    noindex = bool(re.search(r"noindex", p["robots_meta"] or "", re.IGNORECASE))
    checks.append(_check("indexable", 4, not noindex,
                         p["robots_meta"] or "indexable",
                         "Remove noindex if this page should rank."))
    if url:
        checks.append(_check("https", 4, url.startswith("https://"), url,
                             "Serve the site over HTTPS."))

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
        "score": round(got / total * 100) if total else 0,
        "parsed": p,
        "checks": checks,
        "topFixes": top_fixes,
    }


def _fetch_text(url: str) -> str | None:
    request = urllib.request.Request(url, headers={"User-Agent": f"Ranklume/{__version__} (+https://github.com/xenzite/ranklume)"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            if response.status != 200:
                return None
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read().decode(charset, errors="replace")
    except (urllib.error.URLError, OSError, ValueError):
        return None


def load_target(target: str) -> dict:
    """Load a URL, HTML file or site folder, plus robots/sitemap/llms if present."""
    if re.match(r"https?://", target):
        html = _fetch_text(target)
        if html is None:
            raise SystemExit(f"Could not fetch {target}")
        origin = "{0.scheme}://{0.netloc}".format(urlparse(target))
        return {
            "html": html,
            "url": target,
            "robots_txt": _fetch_text(urljoin(origin + "/", "robots.txt")),
            "sitemap": _fetch_text(urljoin(origin + "/", "sitemap.xml")),
            "llms_txt": _fetch_text(urljoin(origin + "/", "llms.txt")),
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


def render_report(result: dict, target: str) -> str:
    rows = "\n".join(
        f"| {'✅' if c['status'] == 'pass' else '❌'} | {c['id']} | {c['detail']} |"
        for c in result["checks"]
    )
    if result["topFixes"]:
        fixes = "\n".join(
            f"{i}. **{c['id']}** — {c['fix']}\n"
            f"   - Why it matters: {c['why']}\n"
            f"   - Impact: **{c['impact']}** · Effort: "
            f"**{'auto (Ranklume can fix it)' if c['effort'] == 'auto' else 'manual (needs your content)'}**"
            for i, c in enumerate(result["topFixes"], 1)
        )
        steps = "\n".join(
            f"{i}. {'Let Ranklume fix' if c['effort'] == 'auto' else 'Fix'} **{c['id']}** — {c['fix']}"
            for i, c in enumerate(result["topFixes"][:3], 1)
        )
    else:
        fixes = "Nothing to fix. 🎉"
        steps = "1. Nothing urgent — re-run Ranklume after your next content change to keep it that way."
    return (
        "# Ranklume SEO report\n\n"
        f"Target: `{target}`  \n**Score: {result['score']}/100**\n\n"
        f"| | Check | Detail |\n|---|---|---|\n{rows}\n\n"
        f"## Top fixes\n{fixes}\n\n"
        f"## Your next 3 steps\n{steps}\n\n"
        "_Generated by Ranklume (Python edition). A score is a checklist result, not a ranking guarantee._\n"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="ranklume.py",
        description="Ranklume core SEO audit (Python edition, stdlib only).",
    )
    parser.add_argument("target", help="URL, HTML file, or site folder")
    parser.add_argument("--json", action="store_true", help="structured output for agents and scripts")
    parser.add_argument("--base", default=None, help="site base URL, e.g. https://example.com (enables the HTTPS check for local files)")
    parser.add_argument("--out", default=None, help="write the Markdown report to this file")
    parser.add_argument("--version", action="version", version=f"Ranklume {__version__} (Python edition)")
    args = parser.parse_args(argv)

    data = load_target(args.target)
    url = data["url"] or (args.base.rstrip("/") + "/" if args.base else None)
    result = audit_html(
        data["html"],
        robots_txt=data["robots_txt"],
        sitemap=data["sitemap"],
        llms_txt=data["llms_txt"],
        url=url,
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
