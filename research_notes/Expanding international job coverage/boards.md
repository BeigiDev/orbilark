# Specialist and regional job boards

## Which public feeds are useful for international job searches?

### Takeaway

On 13 December 2026, the [specialist adapters](../../server/specialists.ts) accepted 401 dated listings from ten public feeds across eight publishers. [Rove normalization](../../server/normalize.ts) classified 147 as remote and 30 as worldwide before deduplication across publishers. Counts reflect a single request to each endpoint and can change on each refresh.

### Cited Findings

| Publisher feed | Accepted | Remote | Worldwide | Evidence and constraints |
| --- | ---: | ---: | ---: | --- |
| [Working Nomads](https://www.workingnomads.com/api/exposed_jobs/) | 37 | 37 | 2 | Includes country and region lists. Keep the [publisher redirect](https://www.workingnomads.com/job/go/2087212/) intact. Some destinations are general hiring pages. |
| [Jobspresso](https://jobspresso.co/feed/?post_type=job_listing) | 20 | 20 | 0 | The creator field includes the employer and geography. A [design job](https://jobspresso.co/job/design-systems-designer-genius-ai/) explicitly limits work to Canada. |
| [NoDesk](https://nodesk.co/remote-jobs/index.xml) | 10 | 10 | 0 | Descriptions can summarize companies. Inspect the [listing itself](https://nodesk.co/remote-jobs/gitlab-staff-backend-engineer-trusted-agentic-development/) for job details and location. |
| [RemotoJob](https://remotojob.com/feed/) | 19 | 19 | 0 | A Spanish introduction can refer to [US-only hiring](https://remotojob.com/oferta/machine-learning-engineer-l3-twilio/). One of 20 entries lacked the structured employer introduction and was skipped. |
| [DjangoJobs](https://djangojobs.net/jobs/feed/) | 100 | 26 | 1 | Work mode, employer and geography are separate fields. A [Python developer posting](https://djangojobs.net/jobs/junior-mid-level-python-developer) lists hybrid as the structured work mode. |
| [Cryptocurrency Jobs](https://cryptocurrencyjobs.co/index.xml) | 47 | 35 | 27 | Many posts include [explicit global language](https://cryptocurrencyjobs.co/operations/acera-defi-trader/). Regional qualifiers in titles take precedence. |
| [Berlin Startup Jobs](https://berlinstartupjobs.com/feed/) | 12 | 0 | 0 | [An engineering role](https://berlinstartupjobs.com/engineering/director-of-engineering-optibus/) illustrates the local focus. The feed can have short excerpts. |
| [MyJobMag Kenya](https://www.myjobmag.co.ke/jobsxml.xml) | 67 | 0 | 0 | Includes [communications openings](https://www.myjobmag.co.ke/jobs/officer-communications-at-bridge-international-1). |
| [MyJobMag Nigeria](https://www.myjobmag.com/jobsxml.xml) | 63 | 0 | 0 | Includes [marketing and finance roles](https://www.myjobmag.com/jobs/lead-paid-social-user-acquisition-at-moniepoint-inc). |
| [MyJobMag South Africa](https://www.myjobmag.co.za/jobsxml.xml) | 26 | 0 | 0 | Many entries are [multiple vacancy roundups](https://www.myjobmag.co.za/jobs/current-vacancies-at-the-building-company-11). Rove excludes common roundup headings before ingestion. |

### Inferences

- For international applications, start with the first six feeds and read the complete employer restrictions. For the other four, location defaults to the publisher's market when the feed provides no finer-grained geography. This is a market classification, not a guarantee of work eligibility. See the [mapping rules](../../server/specialists.ts).
- A public endpoint establishes accessibility. It does not by itself authorize republishing job content. The [adapters](../../server/specialists.ts) retain source links and publication dates, refresh at six- or twelve-hour intervals and ignore entries older than 45 days. All ten represent rolling windows and use the existing [stale-data policy](../../docs/operations.md#imports-and-search).

### Gaps

- Sample links resolved on the verification date. An opened page may still redirect to a general hiring form. The sources do not consistently supply deadlines, employer verification or country eligibility.
- [MyJobMag Ghana](https://www.myjobmagghana.com/jobsxml.xml) included entries from 2023 and had no recent December posting. [Dribbble](https://dribbble.com/jobs.rss) returned empty descriptions and a newest item dated 11 November. [EU Remote Jobs](https://euremotejobs.com/feed/) and [Authentic Jobs](https://authenticjobs.com/feed/) supplied articles. They were excluded.
- To verify field mappings without live traffic, run `node --test tests/specialists.test.ts` from the repository root. See [synthetic regression cases](../../tests/specialists.test.ts). For live verification inspect the Sources page after a scheduled refresh and compare a sample of application links with the feed.
