"""Tests for the Mendserp Python edition. Run from the repo root:

    python3 -m unittest discover -s python -v
    # or, from inside python/:
    python3 -m unittest test_mendserp -v
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mendserp import (SsrfBlockedError, assert_public_url, audit_html, is_private_ip,  # noqa: E402
                      load_target, parse_html, parse_robots, progress_bar, render_report,
                      robots_allows, validate_schema, validate_sitemap)

ROOT = Path(__file__).resolve().parent.parent
GOOD = ROOT / "test" / "fixtures" / "good-site"
BAD = ROOT / "test" / "fixtures" / "bad-site"


def audit_fixture(path: Path) -> dict:
    data = load_target(str(path))
    return audit_html(
        data["html"],
        robots_txt=data["robots_txt"],
        sitemap=data["sitemap"],
        llms_txt=data["llms_txt"],
        url=data["url"],
    )


class ParseHtmlTests(unittest.TestCase):
    def test_extracts_core_fields(self):
        parsed = parse_html((GOOD / "index.html").read_text(encoding="utf-8"))
        self.assertEqual(parsed["lang"], "en")
        self.assertIn("Demo Bakery", parsed["title"])
        self.assertEqual(parsed["canonical"], "https://example.com/")
        self.assertTrue(parsed["favicon"])
        self.assertEqual(parsed["h1_count"], 1)
        self.assertEqual(parsed["images_no_alt"], 0)
        self.assertTrue(parsed["schema_valid"])
        self.assertEqual(parsed["schema_types"], ["Bakery"])

    def test_invalid_schema_is_not_valid(self):
        parsed = parse_html(
            '<html><head><script type="application/ld+json">{oops</script></head></html>'
        )
        self.assertEqual(parsed["schema_count"], 1)
        self.assertFalse(parsed["schema_valid"])


class AuditTests(unittest.TestCase):
    def test_good_site_scores_100(self):
        result = audit_fixture(GOOD)
        self.assertEqual(result["score"], 100)
        self.assertEqual(result["topFixes"], [])

    def test_bad_site_scores_low_with_top_fixes(self):
        result = audit_fixture(BAD)
        self.assertEqual(result["score"], 30)
        failed = {c["id"] for c in result["checks"] if c["status"] == "fail"}
        self.assertTrue(
            {"meta-description", "canonical", "viewport", "lang", "open-graph",
             "h1", "image-alt", "schema", "robots-txt", "sitemap", "llms-txt"} <= failed
        )
        # Top fixes are weight-ordered and carry plain-English help.
        weights = [c["weight"] for c in result["topFixes"]]
        self.assertEqual(weights, sorted(weights, reverse=True))
        for fix in result["topFixes"]:
            self.assertTrue(fix["why"])
            self.assertIn(fix["impact"], {"high", "medium", "low"})
            self.assertIn(fix["effort"], {"auto", "manual"})

    def test_https_check_only_with_url(self):
        html = (GOOD / "index.html").read_text(encoding="utf-8")
        local = audit_html(html, robots_txt="", sitemap="", llms_txt="")
        self.assertNotIn("https", {c["id"] for c in local["checks"]})
        remote = audit_html(html, robots_txt="", sitemap="", llms_txt="",
                             url="http://example.com/")
        https = next(c for c in remote["checks"] if c["id"] == "https")
        self.assertEqual(https["status"], "fail")

    def test_noindex_fails_indexable(self):
        result = audit_html(
            '<html lang="en"><head><title>x</title>'
            '<meta name="robots" content="noindex, nofollow"></head></html>'
        )
        indexable = next(c for c in result["checks"] if c["id"] == "indexable")
        self.assertEqual(indexable["status"], "fail")

    def test_every_failed_check_has_problem_solution_steps_verify(self):
        result = audit_fixture(BAD)
        failed = [c for c in result["checks"] if c["status"] == "fail"]
        self.assertGreater(len(failed), 5)
        for check in failed:
            self.assertIn(check["id"], check["problem"])
            self.assertTrue(check["why"])
            self.assertGreater(len(check["solution"]), 10)
            self.assertGreaterEqual(len(check["steps"]), 3)
            self.assertIn("mendserp.py", check["verify"])
            if check["id"] in {"canonical", "open-graph", "robots-txt", "sitemap",
                               "llms-txt", "viewport", "lang", "twitter-card"}:
                self.assertIn("scripts/fix.mjs", check["command"])
                self.assertIn("--write", check["command"])
        by_id = {c["id"]: c for c in result["checks"]}
        self.assertIn("# Demo Bakery", by_id["llms-txt"]["solution"])
        self.assertIn('og:title" content="Demo Bakery"', by_id["open-graph"]["solution"])
        report = render_report(result, str(BAD))
        self.assertIn("## Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify (every failed check)", report)
        self.assertIn("**Problem:**", report)
        self.assertIn("**Why:**", report)
        self.assertIn("**Exact Solution:**", report)
        self.assertIn("**A-to-Z beginner steps:**", report)
        self.assertIn("**Verify:**", report)

    def test_visual_percentage_bar(self):
        self.assertEqual(progress_bar(0), "░" * 20 + " 0%")
        self.assertEqual(progress_bar(100), "█" * 20 + " 100%")
        self.assertEqual(progress_bar(50), "█" * 10 + "░" * 10 + " 50%")
        report = render_report(audit_fixture(BAD), str(BAD))
        self.assertIn("## Visual summary", report)
        self.assertIn("Overall score  " + progress_bar(30), report)
        self.assertLess(report.index("## Visual summary"), report.index("## Top fixes"))

    def test_report_has_score_fixes_and_next_steps(self):
        report = render_report(audit_fixture(BAD), str(BAD))
        self.assertIn("Score: 30/100", report)
        self.assertIn("## Top fixes", report)
        self.assertIn("Why:", report)
        self.assertIn("## Your next 3 steps", report)


class CliTests(unittest.TestCase):
    def run_cli(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(ROOT / "python" / "mendserp.py"), *args],
            capture_output=True, text=True, timeout=30,
        )

    def test_cli_json(self):
        proc = self.run_cli(str(GOOD), "--json")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["score"], 100)
        self.assertEqual(payload["target"], str(GOOD))

    def test_cli_markdown_report(self):
        proc = self.run_cli(str(BAD))
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("# Mendserp SEO report", proc.stdout)
        self.assertIn("Score: 30/100", proc.stdout)

    def test_v08_critical_cap_evidence_and_js_shell(self):
        data = load_target(str(GOOD))
        noindex = audit_html(
            data["html"].replace("</head>", '<meta name="robots" content="noindex"></head>'),
            robots_txt=data["robots_txt"], sitemap=data["sitemap"],
            llms_txt=data["llms_txt"], url="https://example.com/")
        self.assertEqual(noindex["score"], 49)
        self.assertEqual(noindex["critical"][0]["id"], "indexable")
        self.assertIn("🔴 Critical warnings", render_report(noindex, "x"))
        llms = next(c for c in noindex["checks"] if c["id"] == "llms-txt")
        self.assertEqual(llms["weight"], 1)
        for c in noindex["checks"]:
            self.assertIn(c["severity"], ("critical", "high", "medium", "low"))
            self.assertIn("observed:", c["evidence"])
        shell = audit_html(
            '<html><head><title>App</title></head><body><div id="root"></div>'
            '<script type="module" src="/assets/index-a1b2c3d4.js"></script></body></html>',
            url="https://example.com/")
        js = next(c for c in shell["checks"] if c["id"] == "js-rendering")
        self.assertEqual(js["status"], "fail")
        self.assertIn("empty #root shell", js["detail"])
        self.assertIn("Vite SPA", js["solution"])


class V09GuardAndDeepValidationTests(unittest.TestCase):
    def test_ssrf_guard_blocks_private_and_metadata(self):
        for ip in ("127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.1",
                   "169.254.169.254", "::1", "fe80::1", "fd00::1"):
            self.assertTrue(is_private_ip(ip), ip)
        self.assertFalse(is_private_ip("93.184.216.34"))
        for url in ("http://localhost/admin", "http://127.0.0.1/",
                    "http://metadata.google.internal/", "file:///etc/passwd",
                    "https://user:pass@example.com/"):
            with self.assertRaises(SsrfBlockedError, msg=url):
                assert_public_url(url)
        with self.assertRaises(SsrfBlockedError):
            assert_public_url("https://evil.example/", resolver=lambda h: ["10.1.2.3"])
        self.assertEqual(
            assert_public_url("https://example.com/", resolver=lambda h: ["93.184.216.34"]),
            "https://example.com/")
        assert_public_url("http://127.0.0.1:3000/", allow_private=True)

    def test_robots_longest_match_and_validation(self):
        parsed = parse_robots("User-agent: *\nDisallow: /private\nAllow: /private/public\n"
                              "Disallow: /*.pdf$\nSitemap: /relative.xml\nnonsense\n")
        self.assertFalse(robots_allows(parsed, "https://x.example/private/a")["allowed"])
        self.assertTrue(robots_allows(parsed, "https://x.example/private/public/a")["allowed"])
        self.assertFalse(robots_allows(parsed, "https://x.example/doc.pdf")["allowed"])
        messages = " ".join(i["message"] for i in parsed["issues"])
        self.assertIn("not an absolute URL", messages)
        self.assertIn('not "field: value"', messages)

    def test_sitemap_and_schema_deep_validation(self):
        result = validate_sitemap(
            "<urlset><url><loc>https://example.com/a</loc><lastmod>2999-01-01</lastmod>"
            "<priority>2</priority></url><url><loc>https://example.com/a</loc></url>"
            "<url><loc>/relative</loc></url></urlset>", origin="https://example.com")
        messages = " ".join(i["message"] for i in result["issues"])
        for needle in ("future", "priority", "duplicate", "not an absolute"):
            self.assertIn(needle, messages)
        schema = validate_schema(
            '<script type="application/ld+json">{"@context":"https://schema.org",'
            '"@type":"Article","headline":"H","author":{"@type":"Person","name":"A"},'
            '"datePublished":"2026-12-01"}</script>'
            '<script type="application/ld+json">{"@type":"Product","name":"W"}</script>',
            "https://example.com/a")
        self.assertEqual(schema["richEligible"], ["Article"])
        self.assertIn("offers", " ".join(i["message"] for i in schema["issues"]))

    def test_audit_carries_deep_validation_and_report_section(self):
        result = audit_fixture(GOOD)
        self.assertIn("deepValidation", result)
        self.assertEqual(result["deepValidation"]["sitemap"]["kind"], "urlset")
        self.assertIn("## Deep validation (robots / sitemap / schema)",
                      render_report(result, str(GOOD)))


if __name__ == "__main__":
    unittest.main()
