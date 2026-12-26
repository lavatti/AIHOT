# Security Policy

## Reporting a Vulnerability

If you discover an authorization bypass, secret exposure, injection flaw, or other security issue affecting **LabourLens by Artanovskaya**, please report it privately via [GitHub Security Advisories](https://github.com/lavatti/AIHOT/security/advisories/new) or directly to the Artanovskaya engineering maintainers.

Please include:
- The affected commit SHA, deployment mode, and relevant environment details (sanitized);
- Minimal reproduction steps in an environment you are authorized to test;
- Potential impact and redacted logs or screenshots.

**Do not** disclose exploitable vulnerability details in public issues, discussions, or pull requests, and never attach live secrets, tokens, cookies, user records, or database dumps.

## Secrets & Credentials Hygiene

- **No secrets in git:** Never commit `.env`, `.env.*` (other than `.env.example`), `Portainer/.env`, API keys, `SESSION_SECRET`, `IMG_PROXY_SIGN_SECRET`, or OIDC client secrets.
- **Admin MSP & MCP tokens:** Operator tokens created in `/admin/iam/tokens` are scoped and shown only once. Store them outside the repository (e.g., `~/.config/aihot-admin-mcp.env` with `chmod 600`) and never print or commit them.
- **Logto OIDC authentication:** Public user authentication uses Logto OIDC (`LOGTO_*` environment variables). Keep `LOGTO_APP_SECRET` and session signing keys strictly in runtime environment configuration.
- **External pushes & model calls:** Keep `COLLECT_ENABLED`, `MODEL_CALLS_ENABLED`, and notification push flags disabled during local development and automated tests.
