# Orbilark architecture

Orbilark runs a single private workspace on one host. The dashboard owns the job catalog and tracker. Atlas owns document retrieval and persistent chat. Each component starts independently and stores its own SQLite database. See [migration](migration.md) for what moves between hosts and [operations](operations.md) for the runtime contract.

```mermaid
flowchart LR
  Public[Publisher feeds] --> Import[Scheduled Node workers]
  Import --> Normalize[Normalize and deduplicate]
  Normalize --> DB[(Dashboard SQLite and FTS5)]
  CPU[Local translation] <--> DB
  DB <--> API[Express dashboard]
  API <--> UI[React dashboard]
  UI <--> Local[Browser preferences and threads]
  DB -->|Read only| Connector[Atlas connector]
  Connector --> Library[(Atlas SQLite, passages and vectors)]
  Library <--> Atlas[Atlas API and UI]
  API -. Optional evidence .-> AI[Optional chat service]
  Atlas -. Optional evidence .-> AI
```

## Where models can run

`npm run sync` loads the registry, adapters and SQLite writer. It runs without a chat SDK, chat configuration, model files or Atlas. The [scheduler](../server/index.ts) gives background workers [separate environment allowlists](../server/worker-env.ts). Neither scheduled process receives chat credentials. After an import commits, the dashboard may queue offline translation if local weights are installed. That worker can enrich language search and inferred fields without blocking publication. Atlas can also build a separate local semantic index. The dashboard serves its own lexical search and counts if both workers are absent.

`npm run verify:core` exercises the ingestion and search path against synthetic public feed fixtures. Any unexpected request fails the test. Only deliberate chat interactions can invoke a configured generation endpoint.

## Boundaries and failure recovery

| Boundary | Invariant | Failure handling |
| --- | --- | --- |
| [Registry](../server/registry.ts) → [import](../server/ingest.ts) | Stable IDs, fixed endpoints, per-host pacing, atomic due-time claims | Three workers share rate limits. A failed parse preserves previous listings. Only complete snapshots may infer closure from absence. |
| [Normalization](../server/normalize.ts) → [storage](../server/db.ts) | Job identity survives changes of preferred listing. Deduplication stays within the catalog. Tracker fields belong to the job. | Each source writes in a transaction. Expired tracked items stay inspectable. Removing a source from the allowlist retires its listings. |
| [Translation](../server/translate.ts) → index | Originals remain in payload. English is cached against unchanged source text. Both are searchable. | Missing models leave original text visible. Compare the payload before writing to avoid reverting a newer import. |
| [Dashboard](../src/main.tsx) → [API](../server/api.ts) | Validate inputs, bound page size, keep notes out of list responses, require same-origin writes | Abort stale requests. Show loading when the current query has no usable preview. Refetch on tracker and catalog changes. |
| [Atlas import](../rag/server/sync.ts) → [retrieval](../rag/server/retrieve.ts) | Only public content of preferred active listings crosses the database boundary | Reconcile by stable origin, refresh changed passages and remove discontinued entries. Keyword search remains available while vectors rebuild. |
| [Browser transfer](../src/transfer.ts) → local storage | Only supported app keys migrate. Existing records take precedence. | Reject invalid or oversized exports and roll back interrupted imports. |

## Interactive filtering

The server builds an ordered list of job IDs for one catalog, scope, stage, keyword query and sort. FTS5 handles text and ranking. The [v4 covering index](../server/browser.sql) supports newest-first browsing. [Specialty](../server/specialties.ts) is derived from the displayed title, including English translations, independently of broad category. A role gets its first matching specialty. The ordering is consequential for overlapping fields.

Each distinct combination of filter values is dictionary encoded with location references, salary presence, worldwide flag, posting time and multiplicity. A browser requesting `POST /api/search?preview=1` receives this projection in the first result and echoes its identifier in `X-Preview`. IDs, descriptions and tracker values stay outside the projection. The normal API works without this optimization.

The [same evaluator](../shared/filters.ts) runs in React and Node. A row matching every group contributes to the total and all its facet counts. A row failing only one group contributes alternative counts in that group. Choosing several options within a group means any match. Different groups must all match. An exclusion list automatically includes new options added on later imports. Eligibility can name several countries. Positive country filters also match worldwide roles. Exclusions remove rows explicitly naming an excluded country.

The browser updates totals from its latest projection and requests authoritative cards. A change to the query, scope or sort can require a new projection. The server keeps up to eight snapshots per connection. Local writes, commits from other connections, expiry and a five-minute age cap invalidate them. This is optimized for a single-user workspace. Retest memory and cold-query latency as the catalog grows.

## Deployment and trust

Only expose the loopback ports through a trusted network or authenticated gateway. The host checks do not isolate users. A GitHub repository stores code and workflow definitions. Databases, local exports, credentials, models and migration archives remain private. Provider calls are optional. The dashboard limits model input to public search fields and bounded evidence. The standalone app may also use selected personal documents. See [Atlas privacy](../rag/README.md#settings-and-privacy).

For changes to these boundaries, update the corresponding tests and the [roadmap](roadmap.md). Verify restore to an empty destination before retiring the old host.
