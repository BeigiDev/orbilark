# Creative work and AI project feeds

A live check on 14 December 2026 passed all 30 [new sources](../server/creative.ts) through the dashboard HTTP client and normalizer. These are sample counts before deduplication. Applications, fees and continued availability were not tested.

| Feed                                                                                                                                                              | Catalog   | Listings | Remote | Worldwide |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------: | -----: | --------: |
| 23 employer boards                                                                                                                                                | Jobs      |      986 |     45 |         0 |
| [Dribbble](https://dribbble.com/jobs.rss)                                                                                                                         | Jobs      |       15 |      7 |         0 |
| [Remote Game Jobs](https://remotegamejobs.com/feed.rss)                                                                                                           | Jobs      |       27 |     27 |         0 |
| [Work With Indies](https://www.workwithindies.com/careers/rss.xml)                                                                                                | Jobs      |       56 |     24 |        19 |
| [RWS TrainAI](https://jobs.lever.co/rws)                                                                                                                          | Freelance |       42 |     42 |         0 |
| [Toloka](https://job-boards.greenhouse.io/toloka), [Ogilvy](https://job-boards.greenhouse.io/ogilvy), [VaynerMedia](https://job-boards.greenhouse.io/vaynermedia) | Freelance |        3 |      0 |         0 |

## How to use the feeds

The [employer adapters](../server/employers.ts) cover game studios including Epic Games, Riot Games, 2K, Digital Extremes and Bungie, plus design, audio, journalism and education employers. They check complete snapshots every 12 hours using the [Greenhouse](https://developers.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) public interfaces. Many studio roles require local work. Leave the Remote filter on for explicitly remote opportunities.

The three RSS boards refresh every six hours with a 30-day publication window. Titles can carry client, location and role information even when descriptions are empty. Remote Game Jobs supplies the remote indicator. Only explicit worldwide language qualifies for Worldwide. Work With Indies also has an independent [freelance adapter](../server/specialProjects.ts) that checks client contact links. A listing may appear in both catalogs.

The four project feeds retain freelance titles or contracts with explicit freelance, independent contractor or project-based language. Follow the hiring organization's application route on the original listing. Verify eligibility, especially for language-specific AI work. A 120-day freshness cap limits older postings and a supplied earlier deadline takes precedence. Partial snapshots can leave closed projects visible until the next expiry check. These dates are local limits. Check source deadlines before applying.

## Access limits

[ArtStation Jobs](https://www.artstation.com/jobs/) is in the [manual directory](../src/directory.ts). The directory and a sample posting returned HTTP 403. The [published sitemap](https://www.artstation.com/api/v2/jobs/jobs-sitemap-1.xml) exposed IDs and modification dates without titles, clients or eligibility. Seek an approved feed with listing details before enabling automation. Respect automated collection restrictions on [Useme](https://help.useme.com/en/useme-terms-and-conditions), [Make](https://community.make.com/tos) and [n8n](https://community.n8n.io/tos).

Run `node --test tests/creative.test.ts` offline. To check a live sample, use the [operations guide](operations.md) with a disposable data directory and `SOURCES=dribbble-jobs,indie-games,remote-game-jobs,projects-lever-rws`. A successful import reports parsed counts. Keep the existing installation's source selection intact.
