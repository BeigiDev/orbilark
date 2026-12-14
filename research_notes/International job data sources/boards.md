# International job boards and specialist feeds

## Which sources are useful for international candidates?

### Takeaway

The most targeted starting point was Real Work From Anywhere, supported by regional and specialist feeds. Geographic eligibility still needs review for each listing. [Real Work From Anywhere](https://www.realworkfromanywhere.com/rss-feeds) and [Himalayas](https://himalayas.app/api)

### Cited Findings

- [FMHY Remote Jobs](https://fmhy.net/misc#remote-jobs) links to Real Work From Anywhere, Himalayas, Remote OK, Remotive and We Work Remotely. [FMHY Tech Jobs](https://fmhy.net/misc#tech-jobs) includes Python.org, FOSS Jobs, training and interview resources. These directories mix different purposes.
- Real Work From Anywhere advertises a [public 30-day RSS feed](https://www.realworkfromanywhere.com/rss-feeds) with hourly updates. The [live feed](https://www.realworkfromanywhere.com/rss.xml) returned 122 items at inspection on 2026-12-13 UTC. Some titles named specific regions despite the board's worldwide focus.
- [Jobicy's unified API](https://jobicy.com/jobs-rss-feed) exposes up to 100 recent openings per page in a seven-day discovery window, including employer, job type, country or region, pay metadata and expiry. The [first page](https://jobicy.com/api/jobs?count=100) returned 100 records including employers seeking candidates in Singapore, Brazil, Mexico, Italy, Japan and the UK. Jobicy also offers batch status checks.
- [Himalayas](https://himalayas.app/api) supports ISO country filters, worldwide searches, timezone restrictions and 20 jobs per page. Its [worldwide results](https://himalayas.app/jobs/api/search?worldwide=true&sort=recent) included a role with no country restrictions but limited UTC offsets. Its pubDate is an update time.
- The [We Work Remotely RSS](https://weworkremotely.com/remote-jobs.rss) returned 100 items with publication and expiry dates. In several entries the country field limited an ostensibly global region, including a US-only job. The [Remote OK endpoint](https://remoteok.com/api) returned a legal notice followed by 100 listings, many marked US Only. The [Remotive endpoint](https://remotive.com/api/remote-jobs?limit=100) returned 12 listings.
- [Arbeitnow's API](https://www.arbeitnow.com/blog/job-board-api) updates hourly. Its [main feed](https://www.arbeitnow.com/api/job-board-api) returned 300 jobs with 18 marked remote, including locations outside Germany. Its [UK feed](https://www.arbeitnow.co.uk/api/job-board-api) returned 100 with four marked remote. The remote flag alone does not establish work-from-anywhere rights.
- [Python.org RSS](https://www.python.org/jobs/feed/rss/) returned 20 jobs, with location on the first description line and no per-job publication date. [FOSS Jobs RSS](https://www.fossjobs.net/rss/all/) returned ten openings including worldwide open-source roles and Netherlands-based nonprofit leadership jobs. See the [FOSS Jobs feed directory](https://www.fossjobs.net/rss/).

### Inferences

- Treat counts as observations before deduplication and expiry checks. Prioritize a specific country or timezone restriction over a broad remote label. Keep location unknown when neither the employer nor the feed identifies one.
- Use one recent page per board plus targeted worldwide results. This limits load and makes a first run practical. It omits older records and roles that pass through the first page between refreshes.

### Gaps

- No feed establishes eligibility to work from a specific country, visa sponsorship, payment availability or employer legitimacy. Check the original posting before applying.
- Publication times without offsets are ambiguous. Missing publication times should remain unknown.

## What usage limits affect implementation?

### Takeaway

Use a private, local dashboard with linked attribution and unchanged application URLs. A public redistribution service would need a separate terms review. [Himalayas terms](https://himalayas.app/terms#api), [Remotive terms](https://github.com/remotive-com/remote-jobs-api) and [Arbeitnow](https://www.arbeitnow.com/blog/job-board-api)

### Cited Findings

- [Himalayas API terms](https://himalayas.app/terms#api) require using applicationLink unchanged, showing a visible link, limiting display to operated apps, preventing onward distribution, caching where possible and removing expired jobs. The [documentation](https://himalayas.app/api) allows unauthenticated access and documents HTTP 410 for jobs closed early.
- [Jobicy's fair-use policy](https://jobicy.com/jobs-rss-feed) permits dashboards, derived AI features and retained histories with closed positions excluded from active results. Credit Jobicy, link to the returned URL, avoid scheduling on the hour, cache, respect Retry-After and remain below 30 requests per second per IP.
- [Remotive](https://github.com/remotive-com/remote-jobs-api) reports a 24-hour delay, advises a maximum of four checks daily, requires links and credit, and prohibits sign-up gates or sending jobs to third-party boards.
- [Remote OK's embedded API notice](https://remoteok.com/api) requires a normal followable source link and attribution. Do not use the Remote OK mark without written permission.
- [Arbeitnow](https://www.arbeitnow.com/blog/job-board-api) requests commercial users arrange a fee. The [UK response](https://www.arbeitnow.co.uk/api/job-board-api) requests a backlink.

### Inferences

- A private RSS reader can retain original links and source names. Exclude bulk exports or API forwarding to other services. Treat public and commercial deployments separately.

### Gaps

- The [We Work Remotely RSS guide](https://weworkremotely.com/remote-job-rss-feed) returned a challenge page during inspection, although its feed worked. No onward-publication rights were verified for the RSS feeds. A private feed reader is the intended scope.
