# Security policy

ALAYA INSIDER is a Next.js application with server-side data access. Security reports are welcome; please do not publish exploit details, credentials, personal data, or working attack payloads in public issues.

## Reporting a vulnerability

1. Use **Security → Advisories → Report a vulnerability** in this repository when private vulnerability reporting is enabled.
2. If that option is not available, contact the repository owner through the GitHub profile and ask for a private reporting channel. Do not open a public issue containing exploit details.
3. Include the affected route or component, impact, reproducible steps, and any safe proof of concept. Remove real customer data and secrets.

The maintainer will aim to acknowledge a report within five business days and will coordinate validation, remediation, and disclosure with the reporter. This is a response goal, not a guarantee.

## Supported version

Security fixes target the latest code on `main` and the currently deployed production release. Older commits and unmaintained branches may not receive fixes.

## Repository security settings

The repository owner should enable the following controls in GitHub Settings. These are account/repository controls and cannot be enabled by a source-code commit:

- Protect `main`: require pull requests, require the CI and CodeQL checks to pass, require branches to be up to date, block force pushes and branch deletion, and apply the rules to administrators. For a single-maintainer project, do not require an unavailable second approval; add a trusted reviewer before enforcing one.
- Enable Dependabot alerts and Dependabot security updates.
- Enable secret scanning and push protection where the repository plan supports them.
- Enable private vulnerability reporting.
- This repository is private. **CodeQL and Dependency Review remain skipped**, not passed, because the required GitHub Code Security entitlement/setting is not active. Once the entitlement is available and Code Security is enabled, add the repository variable `ENABLE_PRIVATE_CODE_SECURITY=true` to activate those workflows.
- An independent Semgrep SAST workflow now runs on pull requests, pushes to `main`, weekly and on manual dispatch. It pins Semgrep CLI 1.187.0, runs the community `p/security-audit` rules at ERROR severity with metrics disabled, uses read-only GitHub permissions, and keeps a SARIF artifact for 14 days. PR #187 passed with 25 rules across 630 tracked files and zero ERROR-level findings. Two test files that only call a local Next.js fixture on `127.0.0.1` are explicitly excluded because the upstream HTTP rule treats loopback cleartext as a transport finding; the production source and other tests remain scanned. This additional check is not a replacement for CodeQL, Dependency Review, secret scanning, or a penetration test.
- API authorization regression checks inspect every exported route method independently. A guarded GET cannot make an unguarded POST/PATCH/DELETE pass; public mutating methods are explicitly allowlisted per route and verb.
- Login throttling keeps the per-IP quota when Hostinger supplies a trusted client address. When IP metadata is missing or untrusted, it does not apply a low-quota shared sentinel that could block all administrators; the existing per-account failure lockout and per-account 2FA limit remain active. Hostinger's edge-header overwrite and direct-origin exposure still require verification in the actual hosting environment.
- Proxy client IP parsing uses Node's built-in `net.isIP()` for complete IPv4/IPv6 validation. Malformed address strings in `X-Real-IP` or the single-value `X-Forwarded-For` fallback are mapped to the untrusted sentinel; multi-hop XFF remains rejected. This prevents malformed proxy metadata from becoming rate-limit identities. Hostinger's edge-header overwrite and direct-origin exposure still require verification in the actual hosting environment.
- CI also runs the full-tree `npm audit --audit-level=high` gate and a separate production-only `npm_config_include=prod npm audit --omit=dev --audit-level=moderate` gate. The production-only moderate audit passes. The remaining full-tree moderate advisory is in the development/test tooling chain under `test-exclude`/ `minimatch`; do not apply a blanket major-version override without verifying compatibility. See `docs/ALAYA-INSIDER-MASTER-AUDIT-2026-11-28.md` for evidence and outstanding checks.
- Keep production secrets in Hostinger's environment configuration, not in Git, build logs, or issue comments.
- Keep privileged outbound integrations pinned to their provider endpoints. Amazon OAuth credentials are sent only to the exact official Amazon token endpoints; Supabase Storage is restricted to a root HTTPS `*.supabase.co` project URL; MaxMind database downloads follow one manually validated redirect, and only to MaxMind's documented HTTPS R2 hostname; the license key is never forwarded to that second host. Requests carrying OAuth or Supabase credentials must not follow redirects.

## Operational notes

- Keep `AUTH_SECRET`, administrator credentials, cron secrets, affiliate/API credentials, database connection strings, and SSH material out of the repository.
- Rotate a credential immediately if it may have been exposed. Review related sessions and logs as part of the response.
- Treat admin-authored HTML, CSV imports, uploaded images, affiliate destinations, and all request headers as untrusted input. Keep their existing validation and allowlist boundaries.
- Never assume that an application can be made impossible to hack. Defense in depth, timely updates, monitoring, backups, and a tested recovery path reduce risk but do not eliminate it.
