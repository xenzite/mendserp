# Mendserp — Python edition

The core Mendserp SEO audit in **stdlib-only Python 3.10+**. No dependencies,
no API keys, nothing to install — if Python runs, Mendserp runs.

It uses the same check ids and weights as the Node edition for the core
checks, so scores are comparable across editions:

title · meta description · canonical · viewport · `lang` · Open Graph ·
Twitter card · single H1 · image alt · Schema.org JSON-LD · `robots.txt` ·
`sitemap.xml` · `llms.txt` · favicon · indexability · HTTPS

## Use

```bash
# Audit a live page, an HTML file, or a site folder
python3 python/mendserp.py https://example.com
python3 python/mendserp.py ./my-site
python3 python/mendserp.py ./my-site --base https://example.com

# Structured output for agents and scripts
python3 python/mendserp.py ./my-site --json
python3 python/mendserp.py http://127.0.0.1:8000 --allow-private  # own dev server only

# Save the Markdown report
python3 python/mendserp.py ./my-site --out report.md
```

Every report explains each top fix in plain English — why it matters, its
impact, and whether it is auto or manual — and ends with **Your next 3 steps**.

## Which edition should I use?

- **Python edition** (this folder): the core audit, anywhere Python 3.10+
  runs. Ideal for Python projects, data pipelines and CI images without Node.
- **Node edition** (repo root): the full toolkit — multi-page audits, the
  link-following BFS crawler (`--crawl`), HTML reports, ranking-readiness
  scores, and the safe auto-fix mode (`scripts/fix.mjs`, dry-run by default).
  The Python edition includes the SSRF guard and deep robots/sitemap/schema
  validation (`deepValidation` in `--json`), but not the BFS crawler.

## Test

```bash
python3 -m unittest discover -s python -v
```

A score is a checklist result, not a ranking guarantee. MIT licensed, same as
the rest of Mendserp.
