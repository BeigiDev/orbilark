# Move the complete Orbilark workspace

Use one private ZIP to move the dashboard and Atlas between Docker and native installations. Keep the original databases until you have tested both applications on the destination. For just one application, see [dashboard recovery](operations.md#back-up-and-move-a-workspace) or [Atlas recovery](../rag/README.md#verification-and-recovery).

## What moves

| Included in the ZIP | Restore separately |
| --- | --- |
| Jobs, projects, source state, translations and search indexes | The same code revision, provider settings, source allowlist, keys, private network configuration |
| Bookmarks, notes and application and pitch stages | Dashboard search presets, preferences and browser chat history for each device and origin |
| Atlas documents as extracted text, citations, vectors and conversations | Original uploaded files, model weights, Python environments and dependencies |

The [workspace utility](../scripts/workspace.py) reads live SQLite databases with the online backup API, including committed writes in their WAL files. It checks schema identity, integrity and foreign keys, adds SHA-256 digests and sizes to a manifest, and checks ZIP integrity before publishing. The two snapshots are sequential. For a final move, pause editing, let imports finish and take one last backup. Atlas reconciles listings on startup. A running source sync can leave an interrupted operation that needs time to recover.

**The ZIP contains sensitive information in plain text.** Use trusted encrypted storage and an authenticated transfer channel. Restore only your own trusted backups. Digests detect corruption and provide no sender authentication. Store credentials in a separate secret manager. Keep a second copy off the server. Use fresh filenames for scheduled snapshots and periodically rehearse a restore. Allow free space for the archive and temporary database copies.

## Run the full Docker stack

Use Docker Engine with Compose v2 and Linux containers. Run commands from the repository root. Pulls, installation and Atlas model setup need internet access. Create a private root `.env` from [the example](../.env.example). The stack reads its settings there and from the shell. Configure both browser links for your host before building, for example `VITE_ATLAS_URL=http://127.0.0.1:3211` and `VITE_JOBS_URL=http://127.0.0.1:3210`. Change `PORT` or `ATLAS_PORT` when needed. For a restoration, follow the restore steps below **before starting the new services**.

```sh
docker compose --profile full up -d --build --wait
docker compose --profile full ps
```

Open [the dashboard](http://127.0.0.1:3210) and [Atlas](http://127.0.0.1:3211). The services listen on host loopback and have no login. Use [private remote access](operations.md#access-from-other-devices) to reach them from other devices. Atlas reads the dashboard volume through a read-only mount, including the WAL. Its own data lives in a separate volume. The `full` profile preserves the existing root dashboard volume. A standalone [Atlas](../rag/README.md) started from `rag/` uses a different Compose project and volume. Stop that instance before using its host port for the combined stack.

The default root command without the profile still runs the dashboard alone. Set `COMPOSE_PROFILES=full` to make the combined stack the default. Keep the same Compose project name on restarts. A directory rename can change the default project name.

## Back up or restore Docker volumes

For a combined stack, create `backups/` in the checkout. The isolated maintenance container runs as UID 1000 and needs access to this directory. On Linux, if the directory is absent and your UID differs, create a private directory with `sudo install -d -m 700 -o 1000 -g 1000 backups`. Grant only trusted users access. A backup owned by that UID may need an administrator to copy it. Docker Desktop manages shared folders separately.

```sh
docker compose run --build --rm workspace backup /backups/move.zip
docker compose run --rm workspace verify /backups/move.zip
```

Expect `Verified` and a host file at `backups/move.zip`. Copy the archive securely to the same relative directory on the destination. Confirm the maintenance UID can read it. Use a fresh project name for the new volumes. Keep `AUTO_SYNC=false` in the destination configuration during checks and restore the same `SOURCES` allowlist. Registry changes can retire listings on startup even while scheduled fetches are paused. Stop the old services if reusing the same ports on one host.

```sh
docker compose -p recovered run --build --rm workspace verify /backups/move.zip
docker compose -p recovered run --rm workspace restore /backups/move.zip
docker compose -p recovered --profile full up -d --build --wait
```

Use `-p recovered` for all later Compose commands against this workspace, or set `COMPOSE_PROJECT_NAME=recovered` in its configuration. Avoid volume deletion. To roll back, stop the new services and resume the original project with its original configuration.

## Native backup and recovery

Use Python 3.11+ with SQLite 3.42+ and FTS5. For older system SQLite versions, use the Docker utility to avoid generated column compatibility problems. The utility has no pip dependencies. The default directories are `data/` and `rag/data/`. Supply `--dashboard-dir` and `--atlas-dir` to override either for backup or restore. The script honors exported `DATA_DIR` and `ATLAS_DATA`. It never loads an environment file.

```sh
python3 scripts/workspace.py backup backups/move.zip
python3 scripts/workspace.py verify backups/move.zip
python3 scripts/workspace.py restore backups/move.zip --dashboard-dir recovered/dashboard --atlas-dir recovered/atlas
```

On Windows use `py -3.13` in place of `python3`. Expect `Restored` and two database files. Point the dashboard's `DATA_DIR` and Atlas's `ATLAS_DATA` at the respective restored directories. Set Atlas's `ROVE_DB` to the restored `rove.sqlite` file. Use absolute paths when working from separate directories. Preserve the source allowlist and temporarily disable dashboard automatic sync. Follow [dashboard setup](../README.md#start-the-dashboard) and [Atlas setup](../rag/README.md#start) to rebuild dependencies on the destination.

## Transfer browser data

On each browser profile and site address you use, finish any active replies, then open the dashboard’s help dialog. Under **Move browser data**, select **Export JSON**. The private file includes saved searches, layout, Ask Orbilark conversations and drafts persisted on that origin. It excludes other site storage and data that only exists in a tab. Do this before switching hosts, ports or protocols.

On the destination, restore the matching server database first so saved citations refer to the correct listings. Close other Orbilark tabs and choose **Import JSON**. Select your own export, review the counts and choose **Add and reload**. The browser skips existing search names, chat IDs and layout settings. Imported drafts stay unsent. An unreadable or oversized file (over 16 MiB) is rejected. If browser storage is full, use an empty profile or export the destination data before making space. Both operations run locally. Protect the JSON alongside the ZIP.

## Validate and resume

1. Confirm the application health endpoints return `ok`. Check a known saved role, project translation, tracker note, application stage, Atlas document and chat.
2. Check [Atlas status](http://127.0.0.1:3211/api/status). For the connected stack, expect `syncEnabled` true, a recent `syncedAt` and an empty `syncError`. Allow time for the first import and vector refresh.
3. Reinstall [translation models](operations.md#offline-translation) to translate future listings. The Atlas container builds its encoder automatically. Restore browser data separately on each destination origin. Re-enable scheduled refreshes and restart both services.
4. If recovery fails, inspect the archive and available disk space. The utility refuses existing database, WAL, SHM and journal files. Use a fresh destination after any interrupted restore. Never remove the original to force a retry.

Run `python3 tests/test_workspace.py` for a disposable recovery check. [CI](../.github/workflows/portable.yml) also tests the full Compose profile and restoration to separate volumes.
