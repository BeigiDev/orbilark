# Running and recovering Orbilark

Start with the [installation guide](../README.md#start-the-dashboard). Run commands in the repository root. Orbilark is a single-user application without authentication. Keep the web server and database private. Anyone who can reach the dashboard can read and modify tracker data.

## Publish the presentation site

The [presentation page](../about/index.html) at `/about/` runs independently of the workspace API. Open it from the dashboard menu to present the product without displaying real records. The workspace remains accessible on the same host, so keep its existing access controls.

To publish a separate website, run these commands from a checkout with Node.js 24.12 or newer.

```sh
npm ci
npm run build:site
python3 -m http.server 4180 --bind 127.0.0.1 --directory dist/about
```

Open [the preview](http://127.0.0.1:4180/). Python is only needed for this preview command. Upload **only the contents of `dist/about/`** to an HTTPS static host. Preserve subdirectories and serve `index.html` as the directory index. Asset URLs are relative, so a subpath works too. Keep the site on a separate origin from your workspace and leave both APIs inaccessible to public visitors.

The [site build](../vite.site.ts) bundles the demo, local fonts, licenses and selected artwork. It skips deployment environment files. For a smoke test, filter Freelance by “travel”, bookmark the result and open Saved. Refresh to confirm the sample resets and your theme survives. In the network panel check that the demo requests no `/api/` resources. `npm run build` regenerates both the dashboard and this subdirectory. A regular dashboard build can contain installation-specific links and should stay on your trusted network.

## Upgrading an existing installation

Orbilark keeps the original `rove.sqlite` filename, Compose service and volume names, `rove-` browser keys, `scripts/rove-public` launcher and Atlas `ROVE_DB` setting. These identifiers preserve existing records, including imported job references in Atlas. Keep the same data directory or Compose project and the same browser origin. Run the [backup procedure](#back-up-and-move-a-workspace) for the dashboard and [back up Atlas](../rag/README.md#verification-and-recovery) before upgrading. Stop both apps and sync workers before replacing source files. The scheduled job worker loads code from disk and can apply a migration before the web process restarts.

Opening the dashboard database upgrades schema v1 to v2 using [verticals.sql](../server/verticals.sql), then v2 to v3 using [multilingual.sql](../server/multilingual.sql). The [v4 migration](../server/browser.sql) adds a covering index for filtering. Fresh installs run the [base schema](../server/schema.sql) followed by all migrations in the same transaction. The new columns store project market, detected language and replaceable English text. Existing V2EX projects start in Chinese. Other legacy projects default to English until their next import. Older records and saved searches default to Jobs. No browser storage reset is needed. To roll back, restore the compatible snapshot in a clean data directory alongside the earlier code. Do not lower the schema version manually.

Rebuild both frontends and restart their servers. On the dashboard, compare saved jobs and application stages, reopen a saved search and test a worldwide search. In Atlas, reopen a conversation and check its references. Both development servers use their own HTTP listener for Vite so the two apps can run together.

## Configuration

Defaults work without a configuration file. Copy [.env.example](../.env.example) to `.env` for overrides. Restart Node or run `docker compose up -d` after changing settings. Keep the same source list for the web process and command-line sync.

| Setting | Default and effect |
| --- | --- |
| `VITE_ATLAS_URL` | Optional public-facing HTTP or HTTPS address of Atlas. Adds **Open Atlas** to Ask Orbilark’s chat history. Use an address reachable from the browser. Rebuild with `npm run build` or `docker compose up --build -d` after changing it. Never place secrets in browser variables. |
| `PORT` | `3210` on the host. Compose maps this to container port 3210 on loopback. |
| `HOST`, `ALLOWED_HOST` | Native Node binds to `127.0.0.1`. The API accepts local hostnames and one optional extra hostname. Compose sets its internal bind address and publishes only to the host loopback interface. Host checks provide no user authentication. |
| `DATA_DIR` | Native Node stores `rove.sqlite` and snapshots in `data/`. Compose uses the `rove-data` volume mounted at `/app/data`. Use a local disk with SQLite file locking. |
| `AUTO_SYNC` | `true`. Set exactly `false` to skip automatic fetches. Manual sync still honors provider intervals. |
| `SOURCES` | All feeds by default. To narrow coverage use comma-separated IDs such as `jobicy,ashby-linear,greenhouse-gitlab`. Omitted feeds become inactive. Re-enabling a feed restores its current jobs after the next successful import. |
| `CHAT_BASE_URL`, `CHAT_MODEL`, `CHAT_API_KEY` | [Optional hosted chat](#optional-hosted-chat) uses a trusted HTTPS Responses API base, model ID and server-side bearer key. |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Optional base URL and model name. The model defaults to `llama3.2`. |

List the available source IDs from a native installation without contacting publishers.

```sh
node --input-type=module -e "import { sources } from './server/registry.ts'; console.log(sources.map(s => s.id).join(', '))"
```

## Access from other devices

### Tailscale without a separate sign-in

On a trusted tailnet, keep Orbilark on loopback. Set `TAILSCALE_IP` in the private `.env` file to the server IPv4 address reported by `tailscale ip -4`. Restart Orbilark to load the setting. The IP allows matching browser requests alongside an optional `ALLOWED_HOST`. Restrict access to trusted devices through Tailscale policy. Anyone who can reach the forwarded port can read and edit this workspace.

With the default port, run the following on the host. For a userspace daemon, include `--socket=<daemon-socket>` immediately after `tailscale` in each command.

```sh
tailscale serve --bg --tcp=3210 tcp://127.0.0.1:3210
tailscale serve status
```

Open `http://<server-tailscale-ip>:3210/` on a connected device and try a search. Tailscale encrypts traffic between devices. The browser URL uses HTTP. If it fails, check for conflicting VPN routes, verify `/api/health` on loopback and confirm the server IP in the settings. Remove only this forwarding rule with `tailscale serve --tcp=3210 off`. Keep Orbilark running while forwarding is enabled so the port remains dedicated to it.

### Cloudflare with email verification

The optional [Linux launcher](../scripts/rove-public) runs a private Cloudflare Quick Tunnel. The public HTTPS link works without a VPN. Cloudflare sees traffic through this tunnel and limits access to one mailbox by email code. Anyone who signs in can read and change the entire workspace. Keep the local listener on loopback.

Use a native production build with Bash, Node, curl, GNU grep, flock, setsid and a recent [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) supporting `tunnel --allowed-mail`. Stop any previous server on port 3210. Under `${XDG_STATE_HOME:-$HOME/.local/state}/rove/`, create a private `allowed-email` file containing one email address, with directory permissions 700 and file permissions 600. Keep credentials and address files outside this checkout.

```sh
bash scripts/rove-public start
bash scripts/rove-public status
```

Open the printed address in a private browser window. Expect Cloudflare Access to request your email. Enter the emailed code in that same browser, then try a search. A signed-out request to `/api/status` should redirect to Cloudflare sign-in. If the API returns data while signed out, stop the tunnel immediately with `bash scripts/rove-public stop`.

The launcher starts both processes detached and sets `ALLOWED_HOST` to the exact assigned hostname. It uses port 3210 regardless of native port overrides. Repeating `start` reuses a running tunnel. After a reboot, run `start` again. The URL changes when the tunnel restarts, so use `status` to find the current address. Server-side jobs and application history persist. Browser presets stay with their original site address. Check `tunnel.log` and `dashboard.log` in the same private state directory for errors. Use `stop` to shut down both processes before reverting to `npm start` or changing the mailbox.

## Imports and search

The server checks for due sources at startup and every 15 minutes. A child process runs up to three feed workers. Use `npm run sync` or `docker compose exec rove npm run sync` for a one-time check. An individual source waits for its own interval, currently 3–12 hours. Zero attempts can mean all feeds are current. Failed attempts return a nonzero CLI exit status and leave earlier data available until expiry. An interrupted attempt becomes eligible for recovery after ten minutes.

The [adapters](../server/registry.ts) fetch published JSON or RSS. Orbilark normalizes each response before committing one transaction per source. A source ID and external posting ID identify the listing. Duplicate links and matching company, title, location and workplace across sources can share a job. Each job holds its own saved state, stage and notes, so a change of preferred listing preserves that history. A job can have several publishers. See [coverage and eligibility](#coverage-and-eligibility) for the counting rules.

SQLite uses write-ahead logging so the dashboard can read during imports. The [schema](../server/schema.sql) indexes country and filter fields separately from listing text. FTS5 searches titles, employers, locations, tags, metadata and descriptions with prefix matches. Terms must all match. Relevance gives extra weight to titles and employers. Multiple options in one filter group broaden results. Different groups narrow them.

A successful complete employer snapshot closes missing roles. Rolling board pages can omit active jobs, so those listings depend on a reported deadline or a 30-day last-seen cutoff. Cleanup removes old runs and stale listings without personal state. Saved or tracked roles and jobs with notes retain their records. Confirm availability through the provider before applying.

The `stageCounts` field in `GET /api/status` groups all tracked jobs by application stage, including closed roles. Absent stages have zero jobs. The results count in Applications includes the active search filters.

## Checkbox filters and totals

See [interactive filtering](architecture.md#interactive-filtering) for the count algorithm and cache. Use `specialty` for the title-based discipline and array filters for category, work mode, employment, seniority and source. Existing scalar contact, language, market and country filters remain valid. Multi-value choices for those fields go in `include`. Use `exclude` with any checkbox field for all-except behavior. Send only one mode per field. For example, `{"vertical":"jobs","exclude":{"workplace":["On-site"],"source":["example"]}}` retains other work modes and sources. An empty exclusion list means all checked. An absent selection leaves the field unrestricted. Provider context describes up to 32 choices per field and flags larger selections. Searches apply the complete selection.

## Catalogs and contact methods

The [catalog contract](../shared/verticals.ts) defines the stable IDs `jobs` and `freelance`. Each source belongs to one catalog. Keep source IDs unique across both, since reusing an ID in a different catalog aborts registration. Matching URLs and listing signatures deduplicate within a catalog. Stage labels use [the shared tracker mapping](../shared/model.ts). Saved filters carry the catalog and contact method. The chat provider receives the method, with links and recognizable addresses removed from excerpts. Do not use chat to store personal contact data.

- `GET /api/status?vertical=freelance` reports the project count, pitch stages and feeds. Omitting the parameter returns Jobs. Sync scheduling is shared across both catalogs.
- `POST /api/search` accepts `vertical` and an optional `contact` value of `Email`, `Message`, `Reply` `Form` or `Platform`. An empty string clears the channel filter. The `salary` flag selects disclosed budgets in Freelance. Contact counts apply the other search filters. Job searches keep the previous default. List responses omit notes and include up to 320 characters of project preview.
- Set `direct: true` to omit platform proposals. Use `market` with an English country name and `language` with a lowercase original-language code. Existing `country` filters work eligibility. The public `coverage` object on Freelance status counts unique active projects by named market and original language. It includes `direct`, `translated` and `pending`. Markets may come from the client, project or board, and can be missing. Search results retain a short `original` preview when translated. Fetch `GET /api/jobs/:id` for the complete indexed excerpt in both languages.
- [Regional and global feeds](../reports/Global%20freelance%20source%20expansion.md) include rolling proposal boards, consultant calls and creative contracts. Respect the polling intervals defined by each adapter. A 429 leaves prior data in place until the next regular attempt. The [manual directory](../src/directory.ts) is independent of the index and is excluded from counts and automatic translation.
- [Board feeds](../server/freelance-boards.ts), [community forums](../server/freelance-forums.ts) and [V2EX feeds](../server/freelance-social.ts) refresh on a 12-hour interval. They index rolling samples. WordPress projects expire after 21 days, writing calls after 14 days or an earlier recognized deadline, and forum and V2EX leads after 30 days. An explicit closure can retire a listing earlier. A missing post may remain visible until expiry. Source-specific selection and contact constraints are in the [research report](../reports/Direct%20contact%20freelance%20opportunities.md).
- Every project needs a source URL, contact method, posting date and expiry. A rolling adapter can set `allowEmpty` when it validates the input structure before filtering out unsuitable posts. Zero matches then count as a successful refresh. Malformed or failed responses preserve the last valid data. Check `SOURCES` if a catalog is empty. Explicit allowlists must include the desired source IDs from both catalogs.
- To test, open `/#freelance`, select one contact channel, follow the original post, bookmark a brief and change its pitch stage in a disposable workspace. Confirm the change survives reload and does not appear in Jobs. The [migration tests](../tests/verticals.test.ts) exercise a v1 upgrade, channel counts, scoped identity and observed closures.

## Offline translation

The dashboard can run with just Node. To translate non-English freelance listings, install the CPU runtime and English model packages. Plan for about 3 GB of free space and Python 3.11+ with venv and compatible CTranslate2 wheels. Internet access is needed for setup. Translation runs locally without sending briefs to a provider. The optional chat provider is configured separately.

For native Node, run the following in the project root using the default data directory. On Windows use the virtual environment's `Scripts/python.exe`. Set `DATA_DIR` and any model override in the shell as well as the dashboard environment if you use custom paths. Python does not read the Node `.env` file.

```sh
python3 -m venv data/translation-env
data/translation-env/bin/python -m pip install -r translation/requirements.txt
data/translation-env/bin/python translation/install.py
npm run translate
```

For Compose, set `LOCAL_TRANSLATION=true` in the project `.env` before building. The build installs Python dependencies. Model files live on the existing data volume.

```sh
docker compose build rove
docker compose run --rm rove /opt/translation/bin/python translation/install.py
docker compose up -d
```

The [installer](../translation/install.py) uses the [Argos model index](https://github.com/argosopentech/argospm-index) and [pinned checksums](../translation/packages.json). Model attribution files stay with the weights. Check package-specific licensing before redistribution. Pass language codes to install a subset, for example `translation/install.py fr ja` with the environment's Python. Rerunning skips installed pairs. Recreate the environment when changing operating systems. Set `TRANSLATION_PYTHON` and `TRANSLATION_MODELS` to override the native interpreter and model directory.

The server checks for pending work at startup, after server-driven imports and every 15 minutes. Set `AUTO_TRANSLATE=false` to pause this independently of `AUTO_SYNC`. For a one-off CLI import follow `npm run sync` with `npm run translate`. Limit a retry with `npm run translate -- fr`. Missing or failed pairs leave the original searchable and return a nonzero CLI exit code. Check installed pairs and permissions if counts stall. To add a language, verify the upstream package, tokenizer, checksum, licence and a sample translation before adding it to the manifest.

The [worker](../server/translate.ts) translates small batches outside SQLite transactions. It checks that the original has not changed, then saves English text and updates categories, tags and bilingual full-text search together. Edited text re-enters the queue. Automatic detection and machine translation can misread technical terms or mixed-language briefs. Verify amounts and deadlines on the publisher’s site.

Check **Freelance → Sources** and `GET /api/status?vertical=freelance` for coverage. Open a translated listing, switch between the original and English, then search for a word unique to each version. The [translation tests](../tests/translate.test.ts) exercise cache invalidation, search and concurrent updates without model downloads.

## Coverage and eligibility

The [source registry](../server/registry.ts) is the authoritative list of feed IDs. Within each catalog the Sources page groups listings under the preferred active posting and uses the same filters as Discover. The status API retains the raw active listing count per publisher in `count`. Its `listed`, `remote` and `worldwide` fields count preferred active listings. Reports should distinguish provider records from deduplicated jobs. [Expansion measurements](../reports/Expanding%20international%20job%20coverage.md) include a pre-import comparison.

Keep international candidates visible even when the listing description conflicts with a worldwide board label. The normalizer sets `reviewLocation` and adds a location warning that travels to Atlas. An explicit narrower region in the title or structured location still takes priority. A generic remote tag does not establish worldwide eligibility. Check the original description before applying. Expiry and employer-confirmed closures still follow the normal lifecycle.

The [HTTP client](../server/http.ts) paces shared hiring hosts across workers. An HTTP 429 pauses further calls to the same host within the sync process for at least a minute, respecting longer Retry-After headers. Other hosts continue. Inspect errors on **Sources** and allow the next due refresh to retry. The Himalayas search reads up to 12 numbered worldwide pages and one recent page every six hours. A short, repeated or failed additional page stops pagination. Partial sources retain their last good data until expiry. Workable shortcodes can repeat for several locations and are combined. Hacker News comments are dated leads with a 31-day cutoff.

For verification, check `GET /api/status` for feeds with a last success and no error. Sum `listed` and compare to the unfiltered job total. Filter **Sources** to worldwide, select a job count and confirm Discover matches. Before deploying a selection change, run `npm run backup` and check for missing IDs and changed remote or worldwide classifications across both snapshots. Avoid pointing a test run with a subset of sources at a live workspace.

## Chat privacy and storage

Ask Orbilark stores one local storage record per conversation under `rove-conversation-v1-` in the current browser profile and origin. Records include chat text, drafts, the selected job reference, and compact search cards and filters. They exclude tracker notes and raw job descriptions. The server does not save transcripts in SQLite. Avoid typing private information on shared devices. The history menu deletes the selected record from this browser. Download saves the conversation as plain text, excluding unsent drafts. A storage warning means the browser blocked a write or ran out of space.

Closing the drawer or switching conversations lets pending replies finish in their original chats. Stop cancels the browser request. When Orbilark detects the disconnect it aborts the provider request. Already processed work can still count toward usage. Reloading during a request leaves a retryable question and does not automatically send it again.

To check the interface, open fullscreen, send a search and start a new chat. Type an unsent draft and reload. Check the history for both conversations, verify the draft and job cards, then test Stop and Retry on a longer reply. Review [Optional hosted chat](#optional-hosted-chat) for the messages and public fields sent to the provider.

## Optional hosted chat

The catalog and local assistant work with all chat settings empty. To opt in to an external chat service, configure a trusted HTTPS Responses API base such as `https://gateway.example/v1` in `CHAT_BASE_URL`, an explicit model ID in `CHAT_MODEL` and a server-only bearer key in `CHAT_API_KEY`. The [client](../server/responses.ts) appends `/responses`. The service must support tool calls and the Responses API. Restart Node or recreate the Compose service. Each connected user can consume your provider quota. The full Compose profile passes these settings to both apps.

Any hosted setting selects the hosted configuration path. Partial or invalid settings leave the dashboard on local rules. A failed request or a timeout also falls back to local assistance. Clear the three variables and `OLLAMA_URL` to disable generation. Confirm the configured mode with `GET /api/status`. See [Atlas settings](../rag/README.md#settings-and-privacy) for its own chat controls.

The configured service can receive the current question, up to six prior message texts of at most 1,800 characters each, public search criteria, feed names and refresh times, counts and excerpts from retrieved postings. The [field allowlist](../server/evidence.ts) excludes internal job IDs, listing URLs, tracker notes, saved flags and application stages. If you ask about saved jobs or applications, or search from those views, the questions, results and counts can reveal which roles interest you. Anything typed into chat can be sent. Orbilark requests `store: false` on both calls. Provider data policies still apply.

### Retrieval and citations

[Ask Orbilark](../server/chat.ts) uses retrieval-augmented generation with the dashboard’s SQLite FTS5 index and filters. This keeps the data portable and makes feed changes searchable as soon as the import commits. No embedding service, extra database or training step is required.

1. Orbilark sends current open-job totals, search criteria and any selected or previously displayed roles to the configured service. The browser sends up to six ordered job IDs for follow-ups. The server reads those jobs again and marks missing positions so “the second one” keeps its meaning. A closed job can still appear in saved or tracked results.
2. The model can ask for one read-only `search_jobs` operation. The server validates filters and [searches](../server/search.ts) the same index as Discover. Keywords use weighted full-text ranking. An unrelated search can reset filters. With no matches Orbilark returns the empty result immediately.
3. [Retrieval](../server/retrieval.ts) supplies the full match count and filtered breakdowns. For examples it chooses up to six jobs from the first page, favoring different employers. It ranks description passages by question terms and topics such as compensation or visa restrictions. Each request includes up to 9,000 description characters in total, with a maximum of 5,000 per role.
4. A second request with tools disabled lets the model answer from those results. Numbered references resolve to the returned cards. Out-of-range citations or a failed second request leave the actual search results available with a local summary. Counts and selected-role questions can use the initial context directly.

The model only sees a sample and can misread postings. Orbilark checks citation numbers, but cannot verify that every claim follows from the text. English keyword matching and inferred tags can miss synonyms. Check eligibility, compensation units and deadlines at the source.

To verify, confirm `GET /api/status` shows the expected `assistant`. Start a new chat, ask for three worldwide engineering roles and open a numbered citation. Check the title and company, select **Compare roles**, then use **View results** to compare the total with Discover. Counts can change during imports. For failures, check the launcher's key availability, trusted endpoint, model access and network connectivity without printing secrets. The [offline tests](../tests/chat.test.ts) exercise both requests, privacy, missing references, cancellation and fallback.

## Optional Ollama

Built-in job search, role summaries and interview prompts work locally without a model. To add free-form replies, start a trusted Ollama service, install the chosen model with `ollama pull llama3.2` and set `OLLAMA_URL=http://127.0.0.1:11434` for native Orbilark. For Docker use an endpoint reachable from the container. Container loopback reaches the container itself. Keep model access private.

The [assistant](../server/chat.ts) can send the current question and selected public job fields, including up to 5,000 description characters, to that endpoint. It excludes tracker notes, bookmarks and application history from the listing data. Avoid sensitive details in questions. Verify model answers against the posting. If the endpoint fails, local guidance remains available.

## Back up and move a workspace

For the combined stack and browser data use the [migration guide](migration.md). The procedures below also support standalone database recovery.

A snapshot includes job records, the search index, bookmarks, notes, stages and source history. Browser search presets stay with that browser profile and site address. Record any presets you need before moving. Keep snapshots encrypted outside the working directory or volume. Keep `.env` separate and private.

**Native Node** — run `npm run backup` after the database has been initialized. The command uses SQLite’s online backup API and prints `Verified` plus a timestamped file under `DATA_DIR/backups/` after integrity and foreign-key checks. Copy that file to secure storage. Copying a live database file alone can miss writes in its WAL.

**Compose** — with Orbilark running, substitute the verified filename printed by the first command for `SNAPSHOT.sqlite`. Choose a new host filename for each copy.

```sh
docker compose exec rove npm run backup
docker compose cp rove:/app/data/backups/SNAPSHOT.sqlite ./SNAPSHOT.sqlite
```

## Restore without overwriting the old database

Use a verified snapshot and a compatible checkout. Stop active sync commands and the old server. Set `AUTO_SYNC=false` temporarily and use the same `SOURCES` setting. Restore to a new location so old `-wal` or `-shm` files cannot affect the recovered database.

**Native Node** — create an empty directory, copy the snapshot into it as `rove.sqlite`, set `DATA_DIR` to that directory, then run `npm start` after building. Roll back by stopping Orbilark and restoring the previous `DATA_DIR`.

**Compose** — copy the snapshot to the repository root as `SNAPSHOT.sqlite`. Pick an unused project name such as `rove-recovered`. This creates a separate volume. The copy operation refuses to replace an existing database.

```sh
docker compose stop rove
docker compose -p rove-recovered build rove
docker compose -p rove-recovered run --rm -v ./SNAPSHOT.sqlite:/restore.sqlite:ro rove node -e "const fs=require('node:fs'); fs.copyFileSync('/restore.sqlite','data/rove.sqlite',fs.constants.COPYFILE_EXCL)"
docker compose -p rove-recovered up -d
```

Check [health](http://127.0.0.1:3210/api/health), a known saved role, notes, application stages and a keyword search. Restore automatic updates after validation. Keep using `-p rove-recovered` for commands against that installation. For rollback, stop the recovered service and restart the original with its previous configuration. Avoid `docker compose down -v`, which removes volumes.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Dashboard unavailable | Confirm Node 24.12+ and a successful build or inspect `docker compose ps` and `docker compose logs --tail 50 rove`. Check the published port. |
| Healthy server but empty search | Clear the Remote and date filters. Check **Sources** or [status](http://127.0.0.1:3210/api/status) for last success, next attempt and errors. If automatic updates are off, run sync. |
| HTTP errors or unreadable feeds | Check outbound HTTPS, provider availability, rate limits and schema changes. Respect retry intervals. Other feeds can still refresh. |
| Invalid source ID or unexpected closures | Compare `SOURCES` with the registry. Removing a source closes its listings on startup or sync. Restore the intended list and let the next due import finish. |
| Missing data after a move | Verify `DATA_DIR` or Compose project name. A different project can create a new volume. Keep the original until recovery is confirmed. |
| Unsupported database version | Stop the server, preserve the data directory and use a release compatible with the snapshot. See the [schema guidance](../AGENTS.md). |
