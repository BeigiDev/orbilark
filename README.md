<div align="center">
  <img src="public/orbilark.svg" alt="" width="68" />

  # Orbilark

  **Find work beyond borders.**

  [![Dashboard checks](https://github.com/BeigiDev/orbilark/actions/workflows/ci.yml/badge.svg)](https://github.com/BeigiDev/orbilark/actions/workflows/ci.yml)
  [![Atlas checks](https://github.com/BeigiDev/orbilark/actions/workflows/atlas.yml/badge.svg)](https://github.com/BeigiDev/orbilark/actions/workflows/atlas.yml)
  [![Recovery checks](https://github.com/BeigiDev/orbilark/actions/workflows/portable.yml/badge.svg)](https://github.com/BeigiDev/orbilark/actions/workflows/portable.yml)

  [Quick start](#start-the-dashboard) · [Website demo](#present-or-publish-orbilark) · [Publisher directory](docs/sources.md) · [Architecture](docs/architecture.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md)
</div>

Orbilark is a self-hosted search engine for international jobs and freelance projects. It collects public openings from employer boards, job sites and communities, groups duplicate postings, and lets you search, save and track opportunities in one place.

**No LLM, account, API key or external database is required for the catalog.** Fetching, parsing, classification, deduplication and search run on your machine. After the first import you can search your existing index offline.

![Orbilark showing sample jobs, remote filters, budgets and source links](docs/dashboard.webp)

_Example workspace with fictional listings. [View dark mode](docs/dashboard-dark.webp)._

## Present or publish Orbilark

Open **Menu → About Orbilark** or [the presentation page](http://127.0.0.1:3210/about/) for a tour, a searchable demo, and answers about eligibility, privacy and setup. The demo uses fictional jobs and projects. Its bookmarks clear on reload. For a public website, publish the [standalone static build](docs/operations.md#publish-the-presentation-site) on a separate host. The full workspace contains personal records and has no built-in sign-in.

The **Appearance** button in the header switches between Light, Dark and System. System follows device preferences by default. Each browser origin remembers its own choice. Press `/` to focus the dashboard search or `?` for help.

## Start the dashboard

Clone the [canonical repository](https://github.com/BeigiDev/orbilark) and choose Docker or Node.js.

```sh
git clone https://github.com/BeigiDev/orbilark.git
cd orbilark
```

### Docker Compose

Install Docker with Compose v2 and Linux containers. Run the following to start the dashboard alone.

```sh
docker compose up --build -d --wait
```

To also run [Orbilark Atlas](rag/README.md), the optional document and listing search app, use `docker compose --profile full up -d --build --wait`. Open [Atlas](http://127.0.0.1:3211) after setup. Its image downloads a local embedding model during the build.

### Native Node.js

Use Node.js 24.12 or newer with npm. The default installation needs no Python packages.

```sh
npm ci
npm run verify:core
npm run build
npm start
```

### Check your first import

Open [Orbilark](http://127.0.0.1:3210). The [health endpoint](http://127.0.0.1:3210/api/health) returns `{"ok":true}` once SQLite is responsive. The first import runs in the background and requires internet access. Check **Sources** for each publisher's last successful refresh, next attempt and error details.

> **Deployment boundary**
>
> Each installation serves one workspace without user authentication. The default ports bind to loopback. Keep your data on a trusted network or use an authenticated gateway. See [access from other devices](docs/operations.md#access-from-other-devices).

## Find opportunities

| Goal | How to do it |
| --- | --- |
| Find remote work | [Jobs](http://127.0.0.1:3210/#jobs) opens with **Remote** selected. Search for `Python WFH` or use `designer WFE` to find worldwide listings. Check restriction warnings on individual posts. |
| Exclude options | Choose **Select all** within a filter group and uncheck unwanted values. New options remain included. Counts update locally while matching cards load. **Clear** removes a group's selection. |
| Narrow a field | Combine **Category** and **Specialty** to distinguish business intelligence, data science, AI evaluation, game development, illustration and other disciplines. |
| Contact a client | In [Freelance](http://127.0.0.1:3210/#freelance), choose **Direct only** for email, messages, public replies and forms. A platform proposal can require registration or credits. Orbilark never sends applications. |
| Search across borders | **Project market** describes the client, project or board. **Work eligibility** uses advertised applicant locations. Check residency, time zone and payment conditions at the original link. |
| Track progress | Save searches, bookmark listings, write notes and update **Applications** or **Pitches**. The catalogs maintain separate trackers. On phones, open **Filters** beside the result count. |

## How the catalog works

1. The [registry](server/registry.ts) selects fixed publisher endpoints. [Import workers](server/ingest.ts) claim due feeds, pace requests and validate each response before updating a source.
2. [Normalization rules](server/normalize.ts) strip markup, standardize locations, detect language, classify work modes and identify skills. [Specialty rules](server/specialties.ts) classify the advertised role or deliverable.
3. [SQLite](server/db.ts) retains listing identity, source links and saved state. [Full-text search](server/search.ts) ranks results and shares [filter logic](shared/filters.ts) with the browser.
4. Failed refreshes preserve prior records. A listing may still close before the next refresh. Verify eligibility, rates, rights and deadlines at the publisher.

The [generated directory](docs/sources.md) lists every configured feed, refresh interval and manual destination. It distinguishes automatically indexed sources from sites that require direct browsing. See the [data and analytics](docs/data-sources.md), [creative industry](docs/creative-sources.md) and [international freelance](reports/Global%20freelance%20source%20expansion.md) studies for coverage decisions and regional gaps.

### Optional capabilities

| Feature | Behavior |
| --- | --- |
| [English translations](docs/operations.md#offline-translation) | A separate local worker translates non-English project excerpts if the relevant packages are installed. Search both versions and use **Show original** to verify wording. The catalog works without model files. |
| [Ask Orbilark](docs/operations.md#chat-privacy-and-storage) | Local rules find jobs and summarize listings. You can opt into a [hosted chat service](docs/operations.md#optional-hosted-chat) or [Ollama](docs/operations.md#optional-ollama) for generated answers. Chat does not run during ingestion. |
| [Atlas](rag/README.md) | Search uploaded documents and imported listings with citations. Atlas has its own database and can run independently. Its connector reads active listings and leaves application notes in the dashboard. |

## Operate and maintain

| Task | Reference |
| --- | --- |
| Change ports, feeds, schedules or provider settings | [Configuration](docs/operations.md#configuration) and [example environment](.env.example) |
| Move to another computer or restore a backup | [Migration guide](docs/migration.md) with both databases and a separate browser export |
| Understand the storage, worker and privacy boundaries | [Architecture](docs/architecture.md) |
| Add a source, run tests or report a bug | [Contributing](CONTRIBUTING.md) and [code map](AGENTS.md) |
| Plan changes and evaluate a release | [Development roadmap](docs/roadmap.md) and [release tags](https://github.com/BeigiDev/orbilark/tags) |
| Report a security issue | [Security guidance](SECURITY.md) |

Use the [main branch](https://github.com/BeigiDev/orbilark/tree/main) for current code and instructions. Pin a release tag for a reproducible installation. Keep your databases, browser exports, credentials and backups outside version control. Review [asset attribution](docs/marks.md) and each publisher's terms before redistributing content.
