# Security Policy

Mendserp runs locally with Node ≥ 20, has zero dependencies, and needs no API keys or accounts. It only writes files when you run `scripts/fix.mjs` with `--write`, and it never overwrites existing `robots.txt`, `sitemap.xml`, or `llms.txt`.

## SSRF guard (crawling/auditing URLs)

Every remote fetch — the first URL and every redirect hop, in both editions — refuses localhost, private/loopback/link-local/multicast/reserved and cloud-metadata addresses (including hostnames resolving to them), embedded credentials and non-http(s) schemes. Responses are time- and size-capped, redirects are followed manually with loop detection, robots.txt is respected by default, and requests are rate-limited per host. `--allow-private` disables the address guard and exists only for auditing your own local dev server — never use it on a URL someone else gave you. Known limit: DNS is validated immediately before each request, but the platform fetch re-resolves when connecting, so a hostile DNS server flipping answers between lookups (rebinding/TOCTOU) cannot be fully pinned with zero dependencies without breaking TLS.

## Reporting a vulnerability

If you find a security issue — for example, a way Mendserp could write outside the target directory, overwrite files it should not, or execute unexpected code — please report it privately instead of opening a public issue:

- Email: xenzite@outlook.com
- Or use GitHub's private vulnerability reporting on this repository, if enabled.

Please include steps to reproduce and the affected version. Fixes for confirmed issues will be released as soon as practical, and reporters will be credited unless they prefer to stay anonymous.

## Supported versions

Only the latest release is supported with security fixes.
