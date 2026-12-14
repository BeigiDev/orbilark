# Orbilark Atlas

Search indexed job listings, freelance projects and your own files. Atlas returns source passages with numbered citations and keeps your conversations in SQLite. Copy this directory to run it independently, or connect it to an Orbilark dashboard.

**No chat service or API key is required.** Document extraction, job imports, keyword indexing and retrieval all run on the host. A local MiniLM encoder optionally adds semantic matches. Only generated replies use a chat model.

**Keep access private.** Anyone with network access to this service can read and modify documents and conversations and use the configured model. There is no separate sign-in. Native and Compose installations publish on loopback by default.

## Start

Run commands from this directory. Choose one installation.

**Local keyword search with Node.js 24.12+**

```sh
npm ci
npm run build
npm start
```

This setup supports text, Markdown, CSV and JSON. If the optional encoder is unavailable, Atlas reports semantic search as offline and continues with keyword search. Set `ATLAS_SEMANTIC=false` in `.env` to skip encoder startup. Use either full installation below to add PDF, DOCX and local semantic retrieval.

**Docker Compose v2**

```sh
docker compose up --build -d
docker compose ps
```

The image build downloads a checksum-verified model into the image. Atlas stores its database in the `atlas-data` volume. Use `docker compose logs --tail 50 atlas` to troubleshoot and `docker compose up -d` after changing settings. Keep the volume when stopping.

**Full native setup with Node.js 24.12+ and 64-bit CPython 3.11–3.14**

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r encoder/requirements.txt -r requirements-files.txt
.venv/bin/python encoder/setup.py
npm run build
npm start
```

On Windows use `py -3.13 -m venv .venv` and replace `.venv/bin/python` with `.venv\Scripts\python.exe`. The [encoder guide](EMBEDDINGS.md) covers model files and tests. The optional [Linux launcher](scripts/atlas) uses Bash, curl, setsid, flock and GNU grep. Use `scripts/atlas start`, `scripts/atlas status` and `scripts/atlas stop` instead of running npm start in a terminal. Run start again after reboot. The launcher writes logs under `data/`.

Open [Atlas](http://127.0.0.1:3211/) and [check health](http://127.0.0.1:3211/api/health). Expect a JSON object with `ok` set to true. Use **Knowledge library** to paste text or upload a file. Choose the sources in the composer, ask a question and select a numbered reference to check the passage. **Local search** returns matching excerpts without a language model. When a provider is configured, **Enable AI answers** opens the answer settings.

For a quick check, add a text document containing “The interview panel meets on Tuesday.” Search that document for `interview panel` and open the first citation. Verify the passage and reload the chat. With no chat settings, [status](http://127.0.0.1:3211/api/status) should report `provider` as `Local`.

## Settings and privacy

Choose **Appearance** in the top bar to switch between **Light**, **Dark** and **System**. System follows device changes by default. Atlas remembers the choice in this browser and updates other Atlas tabs at the same address. A dashboard on a different port has its own preference. If browser storage is blocked, the choice applies to the current page. To verify, select Dark, reload, then select System and change the device theme.

Copy [.env.example](.env.example) to a private `.env` and restart. Inject keys from a service manager or shell. Keep them out of source control, frontend variables, files shared with others and screenshots.

| Setting | Behavior |
| --- | --- |
| `CHAT_BASE_URL`, `CHAT_API_KEY`, `CHAT_MODEL` | Optional generated replies require all three settings. Supply a trusted HTTPS Responses API base such as `https://chat.example/v1`, a server-side key and a model ID supported by that endpoint. Atlas appends `/responses`. Partial or invalid settings keep replies local. |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Leave the three `CHAT_*` settings empty to use Ollama. Supply an accessible base such as `http://127.0.0.1:11434` and a locally installed model, default `llama3.2`. Container loopback reaches the container itself. |
| `ATLAS_HOST`, `ATLAS_PORT`, `ATLAS_HOSTNAME`, `TAILSCALE_IP` | Native listener defaults to `127.0.0.1:3211`. The latter two settings allow additional request hostnames. Compose uses a fixed container port and maps the configured host port to loopback. |
| `ATLAS_DATA`, `ATLAS_PYTHON`, `ATLAS_ENCODER_DIR`, `ATLAS_SEMANTIC` | Native defaults are `data`, the local virtual environment, `data/encoder` and enabled. Set semantic to `false` for lexical retrieval only. |
| `VITE_JOBS_URL` | Optional HTTP or HTTPS address for the browser’s **Job dashboard** link. Set before building. Rebuild with `npm run build` or `docker compose up --build -d` when it changes. Browser variables are visible to clients. |
| `ROVE_DB` | Optional path to Orbilark's SQLite database. The legacy name preserves existing installations. See [job import](#job-import). |

For access on trusted devices, set `TAILSCALE_IP` to the server's tailnet IP, restart Atlas, and run `tailscale serve --bg --tcp=3211 tcp://127.0.0.1:3211`. Open `http://<server-tailnet-ip>:3211/`. The URL uses HTTP inside Tailscale's encrypted network. Restrict the port to your devices through tailnet policy. Remove this rule with `tailscale serve --tcp=3211 off` before assigning the port to another service.

Atlas stores extracted text, vectors, chats and cited passage snapshots in SQLite on the server. Original uploaded files are processed in memory. Selecting personal documents or **All sources** defaults to local search. Jobs and freelance scopes can use generated replies automatically when configured. Choose **Local search** before asking a question to keep it on this host. Generated replies share the question, selected passages, counts and up to six same-scope conversation messages of 1,400 characters each with the provider. Questions answered with local excerpts, including fallback replies, stay out of later provider history. Previous chat records keep their original text and citations. Unrecognized provider labels appear as **Previous provider**. Responses API requests use `store: false`. Provider policies still apply. Stop interrupts generation, though upstream usage may already have occurred. Deleting a document removes it and its vectors from search. **Previous chats can retain excerpts and answers.** Delete the relevant chats separately and account for backups when removing sensitive information.

## Job import

Set `ROVE_DB` to the file path on the server. For the native combined checkout use `../data/rove.sqlite`. In Compose, add a read-only mount for the Orbilark database directory, including its WAL files, and set the service's `ROVE_DB` to the in-container database path. Ensure the container user has read access. For a one-time import, point to a verified Orbilark backup instead.

The [connector](server/sync.ts) reads open preferred listings in a separate process at startup, every 15 minutes and on manual sync. It reads job IDs and public postings, excluding notes, bookmarks and stages. A transaction reconciles changed and closed jobs. If the read fails the previous index stays available. Disconnecting the file leaves the last imported snapshot in place. Check the latest successful sync in the library. Availability can change before the next feed refresh.

### Freelance projects

Choose **Freelance projects** in the composer or library to search only project briefs. Try “Find freelance projects with email contact” or “Compare projects with listed budgets.” Open a numbered source to see the contact method and follow **Open brief** for the poster’s instructions. A contact label describes the published route. Verify availability, client identity, payment and terms yourself. Atlas does not send outreach.

With dashboard schema v3 or later, the connector indexes both English translations and the original text. Market and translation labels appear in passage text. Country constraints still apply to eligibility. Try “Find freelance projects with platform proposals” or “Show direct contact projects”. Older snapshots import in the source language. After a translation backfill, run **Sync listings** or wait for the next scheduled import. Local translation models are only required on the dashboard host.

**Orbilark jobs** searches the jobs collection. The chat composer switches from jobs to projects when a question explicitly requests freelance work or gigs. In **All sources**, explicit freelance questions narrow retrieval to projects. When a personal document is selected, it stays isolated. Ordinary jobs labeled as contract or freelance employment remain in the jobs collection.

The [importer](server/sync.ts) reads the catalog field introduced in dashboard schema v2 and allows five project contact values (`Email`, `Message`, `Reply`, `Form` and `Platform`). It skips projects with a missing or unknown channel. Version 1 dashboard snapshots continue to import as jobs. The model receives the channel label. Posting URLs remain in local citations. [Provider filtering](server/answer.ts) masks common email addresses, handles, phone numbers and URLs in evidence, questions and history. Unusual obfuscations may escape these heuristics. Keep private details out of questions and use local search for sensitive work.

Before upgrading, run the [backup procedure](#verification-and-recovery). Startup migrates Atlas versions 1 and 2 to version 3 in a transaction. Existing listing IDs, embeddings and chat history are retained. Run **Sync listings** in the library after upgrading the dashboard. Verify the separate `jobs` and `freelance` counts at `GET /api/status` and check a project citation. Restore the pre-upgrade backup before running an older Atlas release.

## Retrieval and API

- [Extraction](server/extract.ts) accepts up to 8 MiB per file and 500,000 characters, with limits on PDF pages, DOCX expansion and processing time. Use text-bearing, unlocked PDFs. Scan-only pages need OCR outside Atlas.
- [Storage](server/store.ts) deduplicates identical document text and splits it into overlapping passages. SQLite FTS5 indexes every title and passage. The [vector worker](server/vectors.ts) creates one MiniLM vector per file passage and one per job title and summary. New passages are searchable by keyword while vectors build. Indexing resumes after restart.
- [Retrieval](server/retrieve.ts) combines BM25 and cosine rankings, boosts title and term coverage, then prefers diverse employers and documents. It uses exact vector scans suited to a personal library. English country names, remote and worldwide requests and some category and pay phrases narrow job matches. Country searches include worldwide roles. Filters are heuristic. Use Orbilark for precise faceted search.
- [Answer generation](server/answer.ts) receives up to ten passages, six by default. Follow-ups referring to prior examples resolve the current passages again. Citation numbers are checked against those passages. Failed generation returns local excerpts. Missing context, conflicting postings and model errors are possible. Check important claims and eligibility against the original.
- [API routes](server/api.ts) use JSON with same-origin checks. `GET /api/status` reports sync state and vector coverage. `POST /api/search` returns passages without generation or chat storage. `POST /api/chat` returns a persisted chat. Both accept `message`, `scope` and optional `limit`. Scope is `jobs`, `freelance`, `documents`, `all` or a numeric document ID. Pass `chatId` for a follow-up and `localOnly: true` to force local processing. See [shared contracts](shared/model.ts).

Atlas uses the local [lark icon](public/orbilark.svg) and [illustration](public/dusk.webp). Both are bundled so an independent installation can render without the jobs dashboard.

## Verification and recovery

Run `npm test` and `npm run build` for offline tests, type checking and production assets. Install the file dependencies before running the file tests. After setting up the encoder run `ATLAS_TEST_ENCODER=true npm test` to include real inference. Use `npm run dev` for local development. Use a disposable `ATLAS_DATA` directory and unset `ROVE_DB` to test an independent workspace. Verify imported text, a paraphrased search, citations and a chat across reloads. If semantic search is offline check the Python environment, weights and logs. If only excerpts appear check local mode, endpoint and key availability without printing credentials.

Use `npm run backup` or `docker compose exec atlas npm run backup` before upgrades. Expect `Verified` and a timestamped SQLite snapshot after integrity and foreign-key checks. Keep an encrypted copy outside the host. Restore into an empty data directory as `atlas.sqlite`, preserving the original directory. For Compose use a new volume and copy the snapshot into it with permissions for the node user. Restore the encoder files separately or rerun setup. Start the new instance with job sync disabled, verify a known conversation, document search and health, then reconnect the optional job source. Revert to the original directory or volume to roll back.
