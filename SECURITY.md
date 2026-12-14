# Security

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/BeigiDev/orbilark/security/advisories/new). Include a minimal reproduction, affected revision and expected impact. Redact personal data, tokens, cookies, service URLs and job application records.

Each server is a single shared workspace. Anyone with network access to the allowed host can read or change records. Keep it on loopback or use a trusted network with access controls. Follow the [deployment guide](docs/operations.md#access-from-other-devices) and protect [backups](docs/migration.md) as sensitive data.

Incoming listings, uploaded files and generated replies are untrusted. Keep publisher requests bounded and server credentials outside browser builds. Review the [architecture](docs/architecture.md) before changing these boundaries.
