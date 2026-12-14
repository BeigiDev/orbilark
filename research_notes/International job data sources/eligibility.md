# Eligibility, access and job discovery

## Which remote jobs accept international candidates?

### Takeaway
Track work arrangement separately from where a person can work and whether they have authorization. Recheck the employer's current conditions before applying.

### Cited Findings
- A fully remote vacancy can be limited to a country. The structured data standard separates `TELECOMMUTE` from `applicantLocationRequirements` and explicitly excludes citizenship and visa conditions from the latter. [Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/job-posting) and [Schema.org](https://schema.org/applicantLocationRequirements)
- Research on working from home and working from anywhere distinguishes flexibility in scheduling from flexibility in geography. [Harvard Business School](https://www.library.hbs.edu/working-knowledge/how-companies-benefit-when-employees-work-remotely)
- Atlassian conditions relocation on a legal entity, working rights, time zone and management approval. GitLab has country hiring restrictions. [Atlassian](https://www.atlassian.com/company/careers/teamanywhere) and [GitLab](https://handbook.gitlab.com/handbook/people-group/employment-solutions/)
- Work rights can depend on nationality, family circumstances and local law, including within European markets. [Your Europe](https://europa.eu/youreurope/citizens/work/work-abroad/work-permits/index_en.htm)
- Lever distinguishes country, primary location, other locations, commitment and workplace. Ashby includes workplace, employment and compensation fields. [Lever Postings API](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api)

### Inferences
- Treat WFH as a way to search for remote roles. Use WFA and WFE as search shortcuts for expressly worldwide roles. Preserve the source wording to let the applicant check exceptions.
- Keep ambiguous locations unspecified. Preserve EMEA, APAC, LATAM and time zones as written without assuming all member countries qualify. Show compensation in the source currency and period.

### Gaps
- No reliable universal meaning for WFE was found. Country names and structured metadata cannot establish individual eligibility. Employers can put exceptions in the description or on a separate page.

## Can social networks serve as job feeds?

### Takeaway
Use employer postings as the durable source. Treat a social post as a lead unless allowed to ingest and reuse it.

### Cited Findings
- LinkedIn restricts scraping or copying its services by automated means, including bots and browser add-ons. [LinkedIn User Agreement §8.2](https://www.linkedin.com/legal/user-agreement) and [LinkedIn Help](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions)
- Meta explains its restrictions on automated collection without permission and reports enforcement involving Instagram and Facebook. [Meta on scraping](https://about.fb.com/news/2021/04/how-we-combat-scraping/) and [Meta on enforcement](https://about.fb.com/news/2022/07/actions-against-scraping-for-hire/)
- X documents a seven-day recent search, an approved app and bearer token, and restrictions on distributing posts. [Search endpoints](https://docs.x.com/x-api/posts/search/introduction), [authentication](https://docs.x.com/x-api/posts/search/quickstart/recent-search) and [developer policy](https://docs.x.com/developer-terms/policy)
- Hacker News supplies job story IDs through `/v0/jobstories` with individual items retrievable by ID. [Official API](https://github.com/HackerNews/API)

### Inferences
- For a future discovery tool, follow Hacker News job stories to company career pages. Confirm a posting is open and locate the canonical employer link before indexing. Keep social authentication and content out of the default installation.

### Gaps
- The Instagram help page returned a client-rendered shell. The references above document Meta's position, and no explicit access grant for this project was established. No completeness or international coverage claims can be made from social sources.
