# AI, analytics and research job sources

The [data feed list](../server/dataFeeds.ts) adds **62 job feeds** to the [registry](../server/registry.ts). On 14 December 2026 UTC, samples from the public endpoints returned **3,676 openings**, including **817 remote roles**, after local filtering and before cross-source deduplication. Counts fluctuate with hiring and cannot be added directly to the existing dashboard totals. These feeds supply the Jobs catalog. A contract on a hiring board can have a formal application process and gives no assurance of direct client contact.

## What the public feeds supplied

| Publisher interface                                                             | Boards | Openings selected | Remote | Matching specialist titles |
| ------------------------------------------------------------------------------- | -----: | ----------------: | -----: | -------------------------: |
| [Ashby posting API](https://developers.ashbyhq.com/docs/public-job-posting-api) |     35 |             1,964 |    466 |                        759 |
| [Greenhouse job board API](https://developers.greenhouse.io/job-board.html)     |     23 |             1,609 |    323 |                        870 |
| [Lever postings API](https://github.com/lever/postings-api)                     |      3 |                53 |     24 |                         30 |
| [DataCareer Germany RSS](https://www.datacareer.de/feeds/rss.xml)               |      1 |                50 |      4 |               Not measured |

The first three rows represent **61 employers**, sampled through the [employer parsers](../server/employers.ts). The inputs contained 7,949 normalized, unexpired listings after the usual prospect-form checks. Of the 3,626 selected, 1,659 titles matched a broad vocabulary covering data, research, analytics, AI and related disciplines. **137** of those matches were remote. Titles can include adjacent work such as data center operations. Actual category totals depend on the [normalizer](../server/normalize.ts) and cross-source matching.

The employer sample contained 50 distinct normalized country labels across all work modes. A location can cover a region, and a single vacancy can have several locations. None of the sampled employer records established unrestricted worldwide eligibility. Check time zones, payroll and any travel requirements. Examples include an analytics engineer in the Americas at [Metabase](https://jobs.lever.co/metabase), AI integration roles across multiple countries at [ClickHouse](https://jobs.ashbyhq.com/clickhouse), and research roles with travel requirements at [Anthropic](https://job-boards.greenhouse.io/anthropic).

For analytics and business intelligence, try `analytics engineer`, `business intelligence`, `experimentation` and `risk analyst`. Look across [Hex](https://jobs.ashbyhq.com/hex), [Sigma Computing](https://job-boards.greenhouse.io/sigmacomputing), [Upstart](https://careers.upstart.com/jobs) and [Lightdash](https://jobs.ashbyhq.com/Lightdash). For model development, try `inference`, `evaluations`, `machine learning` and `research scientist`. Sources include [OpenAI](https://jobs.ashbyhq.com/openai), [Mistral AI](https://jobs.ashbyhq.com/mistral.ai), [DeepL](https://jobs.ashbyhq.com/DeepL) and [World Labs](https://jobs.ashbyhq.com/worldlabs).

## Selection and freshness

The dashboard polls each feed every 12 hours through the [bounded HTTP client](../server/http.ts). The list uses fixed public endpoints. Each employer retains its own source ID, application link and health record. Regional board URLs matter, including the [EU posting site for Stability AI](https://job-boards.eu.greenhouse.io/stabilityai).

- **47 employer boards** use the complete snapshot rules. Only a valid complete response can retire roles by omission. The [ingestion service](../server/ingest.ts) rejects empty complete boards as a precaution.
- **14 mixed employer boards** use the `focused` adapter. It retains all roles whose titles match the specialist vocabulary and all roles that normalize as remote, including worldwide jobs. The scope stays fixed per board across refreshes. The filter can miss a specialist role with a generic title and can include adjacent jobs. A valid populated input may have zero matches. Filtered boards use rolling retention, so a role can remain until its stated expiry or the [30-day stale-record cutoff](../server/db.ts).
- **DataCareer Germany** publishes a rolling window of posts. Its [RSS feed](https://www.datacareer.de/feeds/rss.xml) supplies a numeric posting ID in the original job link and an employer field. The adapter only uses a location prefix when the next line repeats that employer. It excludes invalid dates, future posts and posts at least 45 days old. Previously indexed posts still follow rolling retention. The board's domain alone does not determine work eligibility. Review its [publisher guidance](https://www.datacareer.de/robots.txt) and [terms](https://www.datacareer.de/terms-and-conditions-privacy-policy/) when changing usage.

## Candidate sources left out

[Aijobs.com](https://aijobs.com/terms) restricts automated collection and its [crawl instructions](https://aijobs.com/robots.txt) exclude RSS. [Nature Careers](https://www.nature.com/robots.txt) also excludes the job RSS path. Use those sites directly unless they approve a supported feed. The most recent entry in the [R-users feed](https://www.r-users.com/feed/) was from May 2024 in the sample. The [Swiss DataCareer feed](https://datacareer.ch/feeds/rss.xml) returned HTTP 404. Recheck availability and freshness before enabling either source.

## Verify from a checkout

Run the offline fixtures after [installing dependencies](../README.md#start-the-dashboard).

```sh
node --test tests/dataFeeds.test.ts tests/employers.test.ts
```

For a live sample, the following read-only check requests four publishers, bypasses database writes and prints normalized counts. Publisher rate limits and current openings affect the result.

```sh
node --use-env-proxy --input-type=module <<'JS'
import { dataFeeds } from './server/dataFeeds.ts'
import { normalize } from './server/normalize.ts'

const ids = ['datacareer-de','ashby-lightdash','greenhouse-stabilityai','lever-metabase']
for (const source of dataFeeds.filter(feed => ids.includes(feed.id))) {
  const rows = (await source.fetch()).map(normalize).filter(row =>
    row && (!row.expiresAt || Date.parse(row.expiresAt) > Date.now()))
  console.log(source.name, rows.length, rows.filter(row => row.workplace === 'Remote').length)
}
JS
```

Use the [operations guide](operations.md#coverage-and-eligibility) for the distinction between raw, active and preferred listings. Never run a restricted `SOURCES` list against the main workspace just to test a feed. Registration disables omitted sources.
