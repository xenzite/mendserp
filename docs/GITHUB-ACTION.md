# Mendserp GitHub Action + SARIF + PR comments

The composite action in [`action.yml`](../action.yml) audits your site on
every push/PR: score gate, baseline regression gate, a summary comment on
the pull request (updated in place, never spammed), SARIF for GitHub code
scanning, and Markdown/HTML/JSON/SARIF report artifacts. Zero dependencies
— the action runs the same `scripts/audit.mjs` as the CLI, so
`mendserp.config.json` (ignore/suppress/weights/custom checks) applies.

## Quick start

Copy [`examples/github-action.yml`](../examples/github-action.yml) to
`.github/workflows/seo-audit.yml` in your repository:

```yaml
name: SEO audit
on: [push, pull_request]
permissions:
  contents: read
  pull-requests: write      # PR summary comment
  security-events: write    # SARIF upload to code scanning
jobs:
  seo-audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # build your site first if needed
      - uses: xenzite/mendserp@main   # pin a tag once released, e.g. @v1.1.0
        with:
          target: dist
          base-url: https://example.com
          fail-under: "80"
          upload-sarif: "true"
```

> Marketplace listing and version tags are published by the repository
> owner; until a tag exists, `@main` tracks the latest Mendserp.

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `target` | `.` | URL, HTML file, or site folder to audit |
| `base-url` | — | Production base URL for local targets (canonical-match + HTTPS checks) |
| `fail-under` | — | Fail the job below this score (0–100) |
| `baseline` | — | Saved baseline audit JSON; any regressed check fails the job |
| `config` | auto-discover | `mendserp.config.json` path |
| `crawl` | `false` | URL targets: BFS crawl instead of one page |
| `max-pages` | `100` | Crawl page cap |
| `sarif-file` | `mendserp.sarif` | SARIF output path (empty disables) |
| `upload-sarif` | `false` | Upload SARIF to code scanning (needs `security-events: write`) |
| `pr-comment` | `true` | Post/update the PR summary comment (needs `pull-requests: write`) |
| `upload-artifacts` | `true` | Upload reports as the `mendserp-report` artifact |
| `node-version` | `20` | Node.js version |
| `github-token` | `github.token` | Token for the PR comment |

Outputs: `score` (0–100) and `gate` (`pass`/`fail`), usable in later steps.

The job fails **after** the comment/artifacts/SARIF steps, so a red gate
still leaves the evidence on the PR. The job summary always gets the same
summary Markdown.

## SARIF without the Action

```bash
node scripts/audit.mjs ./dist --base https://example.com --sarif mendserp.sarif
```

One SARIF rule per check id, one result per failed check instance with the
page as location and the proof evidence attached. Suppressed checks are
emitted with a SARIF `suppressions` entry (`kind: external`, justification
= your written reason from `mendserp.config.json`), so code scanning shows
them as dismissed-with-reason instead of hiding them.

## PR comment without the Action

```bash
node scripts/audit.mjs ./dist --base https://example.com \
  --ci --fail-under 80 --pr-comment comment.md > report.json
```

`comment.md` is compact Markdown (score + readiness bars, gate verdict,
critical issues, top fixes with observed evidence, regressions vs
baseline) tagged with a `<!-- mendserp-pr-comment -->` marker so automation
can update one comment in place. The full report stays in artifacts.

## Baseline workflow

```bash
# once, on a good deploy — commit the result
node scripts/audit.mjs ./dist --base https://example.com --ci > mendserp-baseline.json
```

Then pass `baseline: mendserp-baseline.json` to the action (or
`--baseline mendserp-baseline.json` to the CLI): any check that regresses
pass → fail fails the job and is named in the PR comment with before/after
observed values.
