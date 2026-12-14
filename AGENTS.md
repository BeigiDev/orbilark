# Working on Orbilark

Orbilark is a self-hosted international job and freelance search engine. The public main branch is the canonical source. Read the [README](README.md) first. Follow [contributor checks](CONTRIBUTING.md) and keep the README and [operations guide](docs/operations.md) current as behavior changes. Update the [source research](reports/Expanding%20international%20job%20coverage.md) when feed choices, terms or eligibility assumptions change. Use relative links and keep personal data, credentials, live feed dumps and machine-specific settings out of version control.

See [architecture](docs/architecture.md), [roadmap](docs/roadmap.md) and [migration](docs/migration.md) for system boundaries, release criteria and full-stack recovery. Keep these current.

## Build and verify

- Use Node.js 24.12+ with npm. From the root run `npm ci`, then `npm run dev`. For production run `npm run build` and `npm start`. See [Docker setup](README.md#start-the-dashboard) for Compose v2.
- Run `npm run verify:core`, `npm test` and `npm run build`. Keep acquisition, parsing, classification, deduplication, scheduling and search independent of chat and model services. Expect zero test failures, no TypeScript errors and a generated `dist/index.html`. Use small synthetic fixtures in [tests](tests/) so CI works without feed access.
- Run `python3 tests/test_workspace.py` for backup or deployment changes. For UI changes follow the [identity and asset guide](docs/marks.md) and check narrow and wide layouts, keyboard navigation, loading, empty and error states. Verify a search, a saved job across reloads, a stage change and a chat reply. Use a disposable `DATA_DIR` for experiments. See [configuration and recovery](docs/operations.md) before changing sources or storage.

For the [standalone Atlas app](rag/README.md), run setup, tests and builds from `rag/`. Keep its dependencies, local configuration and database independent. Test its optional Orbilark connector against synthetic data and update the Atlas guide with behavior changes.

The [standalone presentation site](about/) uses fictional data only. Keep it independent of the workspace API and deployment settings. Follow the [static publishing steps](docs/operations.md#publish-the-presentation-site) and [theme checks](docs/marks.md#appearance-and-presentation) when changing it or the appearance controls.

## Code map and conventions

| Entry point | Responsibility |
| --- | --- |
| [src](src/) and [shared/model.ts](shared/model.ts) | React dashboard starting at `main.tsx` and shared search, status and tracker contracts |
| [server/index.ts](server/index.ts) and [server/api.ts](server/api.ts) | Express, static assets or Vite, child process scheduling, request validation and host checks |
| [server/registry.ts](server/registry.ts), [boards](server/boards.ts), [specialist feeds](server/specialists.ts), [community](server/community.ts), [employers](server/employers.ts), [partners](server/partners.ts) | Fixed source registry and provider adapters |
| [server/sync.ts](server/sync.ts), [ingest](server/ingest.ts), [normalize](server/normalize.ts) | Due feeds, validation, plain text, categorization and geography |
| [server/schema.sql](server/schema.sql), [db](server/db.ts), [search](server/search.ts) | Schema version, transactions, deduplication, FTS5 and filter counts |
| [Ask Orbilark](src/Chat.tsx), [conversation state](src/useConversations.ts) and [browser records](src/conversations.ts) | Chat workspace, per-thread requests and [local history](docs/operations.md#chat-privacy-and-storage) |
| [Chat](server/chat.ts) and [optional hosted chat](server/responses.ts) | [Retrieval](server/retrieval.ts), [public evidence](server/evidence.ts), [grounded answers](docs/operations.md#retrieval-and-citations), local fallback and optional Ollama |

Use strict TypeScript with erasable syntax, explicit `.ts` imports on the server and `import type` for types. Node executes server code directly. Follow [Prettier settings](.prettierrc). Keep SQL values parameterized and public job text untrusted.

Run `npm run sources` to refresh [the generated directory](docs/sources.md) after registry or manual directory edits. New adapters implement [Source](server/types.ts), use the [bounded HTTP client](server/http.ts) and return raw jobs with stable IDs and original URLs. Check attribution and rate limits. Mark a source complete only if the response covers every open listing. Test hidden, malformed and region-restricted postings.

Preserve remote and worldwide listings when expanding coverage. Flag conflicting location restrictions for review without removing those roles from their filters. Check existing job IDs, workplace and worldwide labels against a pre-import snapshot. See [eligibility and counts](docs/operations.md#coverage-and-eligibility).

For new freelance sources, read the [global coverage study](reports/Global%20freelance%20source%20expansion.md). Separate project market from work eligibility and platform proposals from direct enquiries. The [translation worker](server/translate.ts) caches English titles and descriptions in schema v3. Preserve originals, invalidate changed translations and reindex both languages. See [offline setup and verification](docs/operations.md#offline-translation).

Keep the [catalog contract](shared/verticals.ts), [search API](docs/operations.md#catalogs-and-contact-methods), [freelance research](reports/Direct%20contact%20freelance%20opportunities.md) and Atlas connector aligned. A project needs a usable route to the poster. Never infer worldwide eligibility from silence. Verify saved jobs and pitch stages in separate catalogs.

Protect tracker data during schema changes. Use `npm run backup` before upgrades and follow the [restore procedure](docs/operations.md#restore-without-overwriting-the-old-database) to check recovery. Add a migration for existing databases alongside fresh schema changes and test reopening an older database. Keep the service private and preserve the chat field allowlist.
