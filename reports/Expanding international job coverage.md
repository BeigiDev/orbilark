# Rove more than doubles remote coverage

For the later addition of a separate project catalog, see [Direct contact freelance opportunities](Direct%20contact%20freelance%20opportunities.md). The counts below refer to the jobs catalog.

Rove gained **4,021 remote listings** in the 13 December 2026 UTC expansion. The [registry](../server/registry.ts) grew by 95 employer boards, ten specialist and regional feeds, and one community feed. All 138 enabled feeds had a successful import. The biggest gain for people seeking work from anywhere came from searching deeper into [Himalayas](https://himalayas.app/api), an existing source. Its worldwide count rose from **20 to 225**.

| Measure | Before | After | Net change |
| --- | ---: | ---: | ---: |
| Successful feeds | 32 | 138 | +106 |
| Active jobs after deduplication | 4,059 | 10,249 | +6,190 |
| Remote | 2,570 | 6,591 | +4,021 |
| Worldwide | 333 | 586 | +253 |
| Disclosed pay | 286 | 868 | +582 |

The two database snapshots use the [dashboard’s counting rules](../server/search.ts). Each job counts once under its preferred active listing. Worldwide roles are a subset of remote roles, and pay can overlap either group. The new feeds accounted for 5,919 preferred listings in the second snapshot. The original feeds also changed during the comparison. The comparison found no missing original job IDs. All 2,570 previously remote jobs and 333 previously worldwide jobs retained those tags. The final worldwide total includes 24 roles with a **Check restrictions** warning. This includes 18 whose original classification excluded them from worldwide searches and six more identified during the review. Some of the worldwide growth is a change in labeling. Totals vary with each refresh.

## Employer boards expand regional hiring

The 80 new Ashby, Greenhouse and Lever boards supplied **2,446 remote postings** before deduplication across sources. Only three carried a worldwide label ([employer checks](../research_notes/Expanding%20international%20job%20coverage/direct.md)). [Moniepoint](https://boards-api.greenhouse.io/v1/boards/moniepoint/jobs?content=true) listed roles in Kenya and Nigeria. [Kraken](https://api.ashbyhq.com/posting-api/job-board/kraken.com?includeCompensation=true) covered Latin America, Europe and South Africa.

Workable and Recruitee added 15 boards, including multilingual support at [SupportYourApp](https://apply.workable.com/supportyourapp/) and freelance market research at [Euromonitor](https://apply.workable.com/euromonitor/). Grouping repeated location rows reduced 3,512 records to 1,329 postings. One recruiter, [Pavago](https://apply.workable.com/pavago/), supplied 990 of the 1,134 remote postings in this group. Different posting IDs can still represent the same client vacancy. Workable also rate-limited some discovery requests ([platform checks](../research_notes/Expanding%20international%20job%20coverage/platforms.md)).

## Smaller publishers surface different kinds of leads

Ten feeds from eight publishers supplied 401 listings, including 147 remote and 30 worldwide before cross-source deduplication. [Cryptocurrency Jobs](https://cryptocurrencyjobs.co/index.xml) supplied 27 of those worldwide listings. [DjangoJobs](https://djangojobs.net/jobs/feed/) and [Working Nomads](https://www.workingnomads.com/api/exposed_jobs/) broadened remote coverage. Berlin Startup Jobs and MyJobMag feeds for Kenya, Nigeria and South Africa added local opportunities, with no confirmed remote roles in the sample ([board checks](../research_notes/Expanding%20international%20job%20coverage/boards.md)).

The [December Hacker News hiring thread](https://news.ycombinator.com/item?id=50716606) yielded 141 qualifying posts, including 62 remote. The [community adapter](../server/community.ts) uses the [Algolia API](https://hn.algolia.com/api) to read top-level comments with a role in a pipe-separated heading. Rove links to the original post and expires it after 31 days. A single post can cover several roles, and employers can fill them sooner.

## Deeper searches uncover worldwide openings

Rove now reads one recent page and up to 12 pages of [worldwide results](https://himalayas.app/jobs/api/search?worldwide=true&sort=recent), up from one worldwide page. The [adapter](../server/boards.ts) paces requests against a shared public quota. A failed later page leaves the earlier results available. Even worldwide results can require specific working hours. Preserve publisher links and keep the index private under the [API terms](https://himalayas.app/terms#api).

## Conclusion

For a geographically flexible search, start with **Worldwide**, then run a second remote search for your country and region. Check time zone overlap, payroll availability and work authorization in the original posting. For future source decisions, track how many distinct roles a candidate can actually apply for after those checks.
