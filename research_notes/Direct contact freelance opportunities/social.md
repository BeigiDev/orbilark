# Public communities and platform contact rules

## Which community feeds offered direct project leads?

### Takeaway
V2EX published dated client requests with email and private messaging instructions. Three rolling feeds yielded four eligible projects on 14 December 2026 in a private test. No outreach was sent. The limits below apply to this snapshot.

### Cited Findings
- V2EX advertises JSON subscriptions publicly on its [outsourcing](https://www.v2ex.com/go/outsourcing), [remote](https://www.v2ex.com/go/remote) and [jobs](https://www.v2ex.com/go/jobs) community pages. The [site introduction](https://www.v2ex.com/about) emphasizes linking to original work, privacy and avoiding AI-generated posts. Its [API 2](https://www.v2ex.com/help/api) requires a personal token. The separate JSON subscriptions worked without an account.
- The [outsourcing feed](https://www.v2ex.com/feed/outsourcing.json) yielded two eligible posts from 50 records. One [GIS team request](https://www.v2ex.com/t/1263993) requested examples via an obfuscated email address and one [short design and testing project](https://www.v2ex.com/t/1258054) requested messaging and in-person work in Hangzhou.
- The [remote feed](https://www.v2ex.com/feed/remote.json) yielded one of 50 records. This [code evaluation project](https://www.v2ex.com/t/1262177) lists 300–1,000 per task, with no currency specified in that amount. The contact route requires a messaging account. Confirm the intermediary and platform conditions first.
- The [jobs feed](https://www.v2ex.com/feed/jobs.json) yielded one of 50 records. A [firmware project](https://www.v2ex.com/t/1261616) describes milestone payments, a local preference in Shenzhen, remote eligibility and email submission instructions.
- The [Hacker News December freelancer thread](https://news.ycombinator.com/item?id=50716611) asks posters to distinguish SEEKING WORK and SEEKING FREELANCER. Its [20 top-level comments](https://hn.algolia.com/api/v1/items/50716611), [19 in November](https://hn.algolia.com/api/v1/items/50338744) and [21 in October](https://hn.algolia.com/api/v1/items/49922572) contained no explicit SEEKING FREELANCER requests in the retrieved text. The [main December hiring thread](https://hn.algolia.com/api/v1/items/50716606) included 31 of 224 top-level comments matching the substring search `freelanc|contract` across the entire comment. These include incidental mentions.
- The [Mastodon hashtag method](https://docs.joinmastodon.org/methods/timelines/#tag) exposed [40 freelance posts](https://mastodon.social/api/v1/timelines/tag/freelance?limit=40), including vendor promotions, service offers and recruiting links. The [25 posts tagged LookingForArtist](https://mastodon.social/api/v1/timelines/tag/LookingForArtist?limit=40) had no post newer than August 2026 at the time checked.

### Inferences
- Use the three V2EX JSON subscriptions as supplemental coverage. Screen for buyer wording, paid project context and a specific contact route. Retain the original Chinese title, metadata and source link. Do not copy contact strings, identity or the full post. Filter seller pitches and expired requests. A 30-day cutoff cannot guarantee a project remains open.
- Keep the existing main HN hiring thread. A generic freelancer thread or hashtag by itself gives too little evidence of a client inviting paid work.

### Gaps
- The English search experience will be incomplete on Chinese-language posts. Short titles can omit technical and payment details. Neither client identity nor willingness to hire internationally was independently verified.

## Which apparent opportunities have contact restrictions?

### Takeaway
A public issue, listing or profile does not by itself establish permission to solicit a client off-platform.

### Cited Findings
- Fiverr forbids soliciting parties introduced through Fiverr to engage or pay off-platform and restricts exchange of details to circumvent its messaging system. See sections 5.2 and 8 of the [Fiverr terms](https://www.fiverr.com/legal-portal/legal-terms/terms-of-service).
- [Expensify’s contribution guide](https://github.com/Expensify/App/blob/main/contributingGuides/CONTRIBUTING.md) explicitly instructs people to avoid direct messages to the team in Slack or Expensify Chat and specifies Upwork as its standard payment route. The [open issue feed](https://api.github.com/repos/Expensify/App/issues?labels=External&state=open&per_page=100) includes posted amounts. [Tenstorrent open bounties](https://api.github.com/repos/tenstorrent/tt-metal/issues?labels=bounty&state=open&per_page=100) included five issues, all with assignees. [GitHub policy](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies) restricts spamming, bulk promotion and use of personal information.
- [Reddit data API terms](https://redditinc.com/policies/data-api-terms) require authorized access, accurate identity and adherence to API limits. Commercial or unsupported uses require a separate agreement. The [forhire RSS probe](https://www.reddit.com/r/forhire/new.rss) returned HTTP 404 in the research environment.

### Inferences
- Exclude these channels from automated direct-client ingestion unless project-specific permissions, eligibility and an approved access path are established. Never reverse-search personal information or automate messaging to reach posters.

### Gaps
- [Upwork’s sharing guidance](https://support.upwork.com/hc/en-us/articles/360049608113-Sharing-information-on-Upwork) and [legal agreement](https://www.upwork.com/legal#useragreement) returned HTTP 403 here. Confirm current conditions and any exceptions in the original terms before use. The [Bluesky public search endpoint](https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=%22looking%20for%20a%20freelance%22&sort=latest&limit=100) also returned HTTP 403. These results establish local access limitations only.
