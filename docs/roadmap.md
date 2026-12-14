# Development roadmap

## Baseline

The [registry](../server/registry.ts) supports separate Jobs and Freelance catalogs. The dashboard offers inclusion and exclusion checkboxes, local count previews, project translation and private tracking. Atlas independently indexes the preferred public listings. The [combined Compose profile and backup utility](migration.md) move this workspace between hosts.

## Delivery order

These are proposed milestones. Numbers in this table are acceptance targets for future work.

| Priority | Deliverable and rationale | Dependencies | Acceptance test |
| --- | --- | --- | --- |
| 1 | Rehearse release upgrades and recovery on Linux, Windows and macOS | Tagged build, [CI](../.github/workflows/portable.yml), spare disk | Restore an encrypted off-host copy on a clean machine, verify tracker and Atlas samples, confirm a second restore refuses collisions, measure time to first search. |
| 2 | Continuously measure search speed as the source list grows | [Search snapshots](../server/search.ts), seeded 10k and 50k datasets | Record median and p95 for first load, repeated clicks and FTS independently. Require local count updates within 100 ms at p95 on the reference laptop under 1 s simulated network delay. Check parity with server totals and expiry. |
| 3 | Increase real coverage where approved access exists | [Data source study](data-sources.md), [creative source study](creative-sources.md), publisher permissions | Track unique incremental listings, first successful import, stale ratio, regional mix, direct contact share and failure rates per publisher. Require tested public feeds before automating manual entries such as ArtStation. |
| 4 | Improve relevance across languages and disciplines | Labeled multilingual sample, specialty and translation fixtures | Review 100 examples per priority discipline, report precision and missed matches, and test compound roles. Verify original text and migration of saved filters when taxonomy changes. |
| 5 | Add opt-in alerts and prioritization | Stable job identity, saved-search storage policy, tracker permissions | Deliver a local daily digest without duplicate alerts on reposts or minor edits. Require explicit configuration before enabling any external notification. |
| 6 | Evaluate scaling beyond one private workspace | Sustained evidence of slow imports, memory pressure or multi-user demand | Benchmark a server database against SQLite on identical workloads. Require authenticated isolation and per-user backup controls before a shared deployment. |

## Release checklist

Run dashboard and Atlas tests and builds, Python recovery tests and the Compose rehearsal. Review any source that loses remote or worldwide coverage. Check keyboard interaction, slow-network totals and a saved exclusion on a phone. Compare pre-upgrade and restored IDs, tracker counts and index coverage. Keep the prior release and verified backup until rollback has been rehearsed. Update [architecture](architecture.md), the relevant source studies and this roadmap with each substantive change.
