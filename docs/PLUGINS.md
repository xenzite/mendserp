# Plugin / extension API (#29)

Community checks for Mendserp, written as small local JavaScript
files. Zero dependencies, no build step, no registry to trust.

> **Trust rule:** a plugin is local code and runs with your
> permissions, exactly like a script you run yourself. Only load
> plugins you wrote or have read. Mendserp refuses remote URLs and
> bare package names in config, so a config file can never pull code
> off the network — but a local file you point at is your code.

## Quick start

Copy [examples/example-plugin.mjs](../examples/example-plugin.mjs)
into your project, adapt the checks, and register it in
`mendserp.config.json` next to your site:

```json
{
  "plugins": ["./mendserp-plugins/my-checks.mjs"]
}
```

```bash
node scripts/intel.mjs plugins ./my-site     # plugin checks only
node scripts/audit.mjs ./my-site             # plugins run inside the audit too
```

Paths resolve relative to the config file. Only `.mjs`/`.js` local
paths (`./…`, `../…`, absolute) are accepted.

## Plugin shape

```js
export default {
  name: 'my-checks',            // required, shown in reports
  version: '1.0.0',             // optional
  description: 'What these protect', // optional
  checks: [                     // required, non-empty
    {
      id: 'contact-link',       // required: lowercase/digits/hyphens, unique in the plugin
      description: 'Every page links to the contact page', // required
      severity: 'medium',       // optional: critical|high|medium|low (default medium)
      why: 'Why this matters',  // optional, used in reports
      fix: '<a href="/contact">Contact</a>', // optional solution snippet
      steps: ['Add it to the footer.', 'Redeploy.'], // optional
      run(page) { /* required */ },
    },
  ],
};
```

Validation is strict and readable: a malformed plugin fails with a
list of exactly what is wrong, before any check runs.

## The `page` context

`run(page)` is called once per audited page with plain data extracted
from the served HTML:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string | site-relative path or absolute URL |
| `title`, `description`, `canonical`, `lang` | string \| null | null when absent — guard for it |
| `h1` | string[] | all H1 texts |
| `headings` | `{level, text}[]` | document order |
| `text` | string | visible body text |
| `wordCount` | number | |
| `anchors` | `{href, text, rel, ariaLabel}[]` | |
| `images` | `{src, alt, width, height, loading, srcset, …}[]` | `alt` is null when the attribute is absent |
| `schemaTypes` | string[] | JSON-LD `@type` values |
| `jsonLd` | object[] | parsed JSON-LD blocks |
| `html` | string | raw served HTML, for anything the fields miss |

## Return values

- `true` — pass. `false` — fail with the check's description/fix.
- `{ status: 'pass' | 'fail' | 'skip', evidence, problem, why,
  solution, steps, verify, severity }` — full control; every field is
  optional except `status`. `evidence` should name what was observed
  on that page (it becomes the proof trace).
- A Promise of any of the above (5 s timeout per page/check).
- Throwing is safe: the error becomes a `plugin-<id>-error` issue with
  the message, and the audit continues. A crashing check is reported
  as unknown, never as passed.

## Report integration

Plugin results use the standard Mendserp shape: visual percent
summary, per-check pass/fail/error table with pass rates, and every
failure as Problem → Why → Exact Solution → A-to-Z beginner steps → Code example → Verify with proof, in
Markdown/HTML/JSON/CSV. During `audit`, plugin issues append as a
Depth section; the core score is unchanged (community checks are
evidence, not a silent re-grade). To make a rule affect the score,
use a config `customChecks` entry instead — see [CONFIG.md](CONFIG.md).

## Sharing a plugin

Publish the single `.mjs` file anywhere (gist, repo, npm tarball) and
tell users to copy it into their project and register the path.
Reviewers should read the file before registering it — that is the
whole security model, and it is stated plainly on purpose.
