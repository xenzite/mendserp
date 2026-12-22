"""Tests for the Ranklume Python edition. Run from the repo root:

    python3 -m unittest discover -s python -v
    # or, from inside python/:
    python3 -m unittest test_ranklume -v
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ranklume import audit_html, load_target, parse_html, render_report  # noqa: E402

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
        self.assertEqual(result["score"], 15)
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

    def test_report_has_score_fixes_and_next_steps(self):
        report = render_report(audit_fixture(BAD), str(BAD))
        self.assertIn("Score: 15/100", report)
        self.assertIn("## Top fixes", report)
        self.assertIn("Why it matters:", report)
        self.assertIn("## Your next 3 steps", report)


class CliTests(unittest.TestCase):
    def run_cli(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(ROOT / "python" / "ranklume.py"), *args],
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
        self.assertIn("# Ranklume SEO report", proc.stdout)
        self.assertIn("Score: 15/100", proc.stdout)


if __name__ == "__main__":
    unittest.main()
