# Employer job feeds

## Which interfaces support a private international search?

### Takeaway

Three official interfaces expose public postings by employer. Keep the scope personal and link applicants to the original listing. [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) · [Greenhouse](https://developers.greenhouse.io/job-board.html) · [Lever](https://github.com/lever/postings-api)

### Cited Findings

- Ashby exposes the current postings by board name with optional compensation, primary and secondary locations and a last publication time. It explicitly restricts unlisted jobs to direct links. Its broad `isRemote` field includes hybrid work. Prefer `workplaceType`. [Public Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- Ashby offers an hourly partner feed with employer opt-in and an application process for integrations. [Dedicated Partner Job Feeds](https://developers.ashbyhq.com/docs/dedicated-partner-job-feeds)
- Greenhouse's GET endpoints work without credentials, may be rate limited, and accept `content=true` to include descriptions. A null internal job ID denotes a prospect post. The post ID identifies the public listing and can differ from the internal job ID. [Job Board API](https://developers.greenhouse.io/job-board.html)
- Lever explicitly describes public visibility and third-party scraping of published jobs. Its site endpoint returns JSON via `mode=json`, with optional pay, workplace, country, task lists, original posting and application links. It disallows cross-origin requests from unrelated browser domains. [Lever Postings API](https://github.com/lever/postings-api/blob/master/README.md)

### Inferences

- Poll the public endpoints server-side, at low frequency, one request per employer. Keep the original URL and the employer as the source, restrict ingestion to public vacancies and direct applications off-site.

### Gaps

- I found no general license for republishing all these employers’ full posting text. Review individual permissions and partner terms before public distribution.
- A creation or last-publication timestamp can differ from the original opening date. Posting dates alone cannot establish whether a job remains open.

## Where do candidate locations differ from workplace labels?

### Takeaway

Remote employers often recruit within regions. Use a dedicated worldwide filter only where the source explicitly states unrestricted geography. [GitLab](https://boards-api.greenhouse.io/v1/boards/gitlab/jobs?content=true) · [Canonical](https://boards-api.greenhouse.io/v1/boards/canonical/jobs?content=true)

### Cited Findings

- In a 13 December 2026 check of full board responses, [Canonical](https://boards-api.greenhouse.io/v1/boards/canonical/jobs?content=true) distinguished jobs marked “Home based - Worldwide” from EMEA positions. [Grafana Labs](https://boards-api.greenhouse.io/v1/boards/grafanalabs/jobs?content=true) listed remote roles by country, including Spain and Sweden. [Monzo](https://boards-api.greenhouse.io/v1/boards/monzo/jobs?content=true) used “Remote (UK)”.
- [PostHog](https://api.ashbyhq.com/posting-api/job-board/posthog?includeCompensation=true) listed a technical support position with location “Remote” and postal country “US | EU”. [Linear](https://api.ashbyhq.com/posting-api/job-board/linear?includeCompensation=true) listed the European Union in its postal country field. These fields contain region names as well as countries.
- Smaller or sector-specific boards broaden regional coverage. [CI&T](https://api.lever.co/v0/postings/ciandt?mode=json) listed remote work in Brazil and Colombia, [JumpCloud](https://api.lever.co/v0/postings/jumpcloud?mode=json) in Mexico and India, [Veeva](https://api.lever.co/v0/postings/veeva?mode=json) in several European countries and [Zapier](https://api.ashbyhq.com/posting-api/job-board/zapier?includeCompensation=true) in APAC.
- [Supabase](https://api.ashbyhq.com/posting-api/job-board/supabase?includeCompensation=true) offered both “Remote, Global” and “Remote, Japan”. [Wikimedia Foundation](https://boards-api.greenhouse.io/v1/boards/wikimedia/jobs?content=true) used “Remote” without a country in its location field.

### Inferences

- Preserve all supplied locations and retain region qualifiers for text search. In particular, a generic “Remote” does not guarantee that the employer can hire in the applicant's country.

### Gaps

- These are changing live feeds. Examples describe the check date, and cannot guarantee ongoing availability, immigration eligibility or the right to work from a specific country.
