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

from mendserp import audit_html, load_target, parse_html, progress_bar, render_report  # noqa: E402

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
        self.assertIn("## Problem → Solution (every failed check)", report)
        self.assertIn("**Problem:**", report)
        self.assertIn("**Why:**", report)
        self.assertIn("**Solution** — copy-paste this:", report)
        self.assertIn("**Steps:**", report)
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


if __name__ == "__main__":
    unittest.main()
