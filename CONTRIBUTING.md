# Contributing to Orbilark

Use [main](https://github.com/BeigiDev/orbilark/tree/main) as the starting point for changes. The [code map](AGENTS.md) describes the entry points and [architecture](docs/architecture.md) covers the decisions behind them. For bugs, include the app, platform, version, steps, expected behavior and a small synthetic example. For vulnerabilities follow [security guidance](SECURITY.md).

## Local checks

With Node.js 24.12+ installed, run the following from the repository root.

```sh
npm ci
npm run verify:core
npm run sources -- --check
npm test
npm run build
```

Use `npm run dev` for interactive work. Choose a disposable `DATA_DIR` when testing schema changes, automatic refresh or source allowlists. A healthy build produces `dist/index.html`. Run `python3 tests/test_workspace.py` for the [backup and recovery](docs/migration.md) path. For Atlas changes also run the [independent Atlas checks](rag/README.md#verification-and-recovery) in `rag/`.

## Add a publisher

1. Confirm that the publisher allows the intended access. Prefer public feeds. Respect rate limits, attribution and geographic restrictions. Put manual-only destinations in [the external directory](src/directory.ts).
2. Implement [Source](server/types.ts) with a stable ID and fixed origin. Use the [bounded request helpers](server/http.ts). A complete feed must contain every open position. Partial feeds need explicit closure evidence or expiry.
3. Register the source in [the registry](server/registry.ts). Distinguish client market, work eligibility and worldwide claims. Include an actionable contact route for freelance projects. Preserve source text and original links.
4. Test parsing, malformed responses, hidden or closed posts, dates, duplicates and eligibility using synthetic fixtures. A publisher outage must leave existing entries intact. Keep the ingestion path independent of generation services.
5. Run `npm run sources` and include the updated [directory](docs/sources.md). Document access constraints and verification alongside the relevant source study.

## Before opening a pull request

Update the maintained guide for changed behavior. Include the verification commands and outcome, plus screenshots with fictional data for visual changes. Keep personal contact details, real feed dumps, credentials, workspaces and local host settings out of commits. Check `git diff --check` and the staged file list. Review [the roadmap](docs/roadmap.md) for broader release criteria.
