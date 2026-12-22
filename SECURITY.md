# Security Policy

Mendserp runs locally with Node ≥ 20, has zero dependencies, and needs no API keys or accounts. It only writes files when you run `scripts/fix.mjs` with `--write`, and it never overwrites existing `robots.txt`, `sitemap.xml`, or `llms.txt`.

## Reporting a vulnerability

If you find a security issue — for example, a way Mendserp could write outside the target directory, overwrite files it should not, or execute unexpected code — please report it privately instead of opening a public issue:

- Email: xenzite@outlook.com
- Or use GitHub's private vulnerability reporting on this repository, if enabled.

Please include steps to reproduce and the affected version. Fixes for confirmed issues will be released as soon as practical, and reporters will be credited unless they prefer to stay anonymous.

## Supported versions

Only the latest release is supported with security fixes.
