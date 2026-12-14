# Security policy

## Reporting

Please report vulnerabilities privately via GitHub Security Advisories ("Report a vulnerability") on this repository. Do not open a public issue for security bugs. We aim to acknowledge within 72 hours.

## Model & defaults

- Agents connect **outbound** with per-agent bearer tokens (shown once, stored as peppered SHA-256 hashes, rotatable/revocable). Agent machines are never exposed directly, and the platform offers **no unrestricted remote shell** — agents only receive task envelopes and report structured progress/results.
- Human approval is required for tasks flagged `approvalRequired` and for agent-requested sensitive actions (`approval_requested` frames).
- Passwords: scrypt. Access tokens: short-lived HS256 JWTs. Refresh tokens: rotating, hashed at rest.
- Set long random `JWT_SECRET` and `AGENT_TOKEN_PEPPER` in production (`.env.example` values are dev-only).
- Run API/worker only on trusted networks or behind TLS termination; terminate TLS in front of `/agent/ws` for internet-facing deployments.

## Supported versions

Pre-1.0: fixes land on `main`; pin a commit for production use.
