# mendserp.config.json — project configuration

One optional JSON file per project. Mendserp discovers it next to the
audited folder (or in the current directory for URL targets); point
elsewhere with `--config path`, skip it with `--no-config`. The MCP
`audit`/`crawl` tools and the GitHub Action honour it too.

Invalid config is an error (exit 2) with a readable list — a typo that
silently does nothing is worse than a failure. Suppressions require a
written `reason`: accepted findings stay visible in every report as
**suppressed** (with the reason), never silently dropped.

```json
{
  "ignore": ["drafts/**", "**/*.draft.html", "admin/**"],
  "suppress": [
    { "check": "llms-txt", "reason": "Decided against llms.txt for this site" },
    { "check": "word-count", "path": "legal/**", "reason": "Short legal pages are intentional" }
  ],
  "weights": { "title": 12, "twitter-card": 0 },
  "customChecks": [
    { "id": "privacy-link", "description": "Every page links the privacy policy",
      "type": "require-text", "pattern": "/privacy", "weight": 3 },
    { "id": "no-lorem", "description": "No placeholder copy ships",
      "type": "forbid-text", "pattern": "lorem ipsum" },
    { "id": "og-image-meta", "description": "og:image is set for sharing",
      "type": "require-meta", "pattern": "og:image" },
    { "id": "product-schema", "description": "Product pages carry Product schema",
      "type": "require-schema-type", "pattern": "Product", "path": "products/**" },
    { "id": "min-words-150", "description": "At least 150 words of real content",
      "type": "min-words", "value": 150 }
  ],
  "plugins": ["./mendserp-plugins/my-checks.mjs"],
  "report": { "client": "Acme Ltd", "logo": "https://acme.example.com/logo.png",
              "preparedBy": "Team SEO" }
}
```

## Fields

### `ignore` — glob patterns for pages to skip

Folder audits skip matching pages (listed as `ignoredPages` in JSON and
named in the report); crawls skip matching URL paths (the start URL is
always crawled). Glob syntax: `**` any depth, `*` within one segment, `?`
one character. A pattern without `/` matches the basename at any depth
(`*.draft.html`); `drafts/**` also matches `drafts` itself.

### `suppress` — accepted findings, with reasons

Each entry: `check` (id), `reason` (required), optional `path` glob to
scope it. Suppressed checks keep their original status in JSON
(`originalStatus`, `suppressedReason`), leave the score denominator, are
excluded from top fixes and the critical cap, and appear in SARIF with a
suppression justification. They still show in Markdown/HTML reports under
"Project config" — suppressing is a recorded decision, not a hiding place.

### `weights` — scoring weight overrides

Map of check id → weight 0–20 (default weights and reasoning:
[SCORING.md](SCORING.md)). Weight `0` makes a check report-only. Applies
to built-in, site-wide, crawl and custom checks. The original weight is
kept as `defaultWeight` in JSON.

### `customChecks` — simple project rules

Evaluated on every audited page (respecting optional `path` glob):

| Type | Needs | Passes when |
| --- | --- | --- |
| `require-text` | `pattern` (literal, case-insensitive) or `regex` | text/regex found in the served HTML |
| `forbid-text` | `pattern` or `regex` | not found |
| `require-meta` | `pattern` = meta name/property | a matching `<meta>` tag exists |
| `require-schema-type` | `pattern` = Schema.org `@type` | JSON-LD declares that type |
| `min-words` / `max-words` | `value` | word count within the bound |

Each rule needs `id` (lowercase-hyphen, must not collide with a built-in
check), `description` (what it protects — shown as the fix guidance), and
optionally `weight` (default 3), `severity`, `path`, and `fix` (exact
remediation text). Custom checks appear everywhere built-ins do: reports,
JSON, CSV, SARIF, PR comments, drift.

### `plugins` — community checks (v1.3)

Array of **local** `.mjs`/`.js` file paths (relative to the config
file) exporting `{ name, checks: [{ id, description, run(page) }] }`.
Remote URLs and package names are refused. Plugins run via
`intel plugins <dir>` and automatically during `audit` of a local
folder; they are local code running with your permissions — only load
code you trust. Full API: [PLUGINS.md](PLUGINS.md); starter:
`examples/example-plugin.mjs`.

### `report` — client-report branding (v1.3)

`client`, `logo` (https URL, local path, or `data:image/…` URI),
`preparedBy`, `footer` — used by `audit --client-report client.html`
and `intel client-report`. CLI flags override config. Without a logo
the report shows a placeholder with setup instructions.
