# Direct freelance boards

## Where can an independent contractor contact clients?

### Takeaway

WordPress Jobs and Freedom With Writing supplied 15 distinct leads with a documented email or publisher form path in the 14 December 2026 check. The count is a snapshot of filtered output from the [WordPress board](https://jobs.wordpress.net/) and [writing RSS](https://www.freedomwithwriting.com/freedom/feed/).

### Cited Findings

- [WordPress Jobs](https://jobs.wordpress.net/) listed nine roles, including three tagged Project. Its [FAQ](https://jobs.wordpress.net/faq/) says jobs are moderated, employers should leave contact information, and posts run for 21 days unless removed sooner. The site permits pro bono projects for non-profits.
- The [Elementor client brief](https://jobs.wordpress.net/job/wordpress-elementor-developer-for-vps-hosting-website/) included a $1,000–$2,500 USD budget and an Apply via Email link. The [Brazilian Portuguese](https://jobs.wordpress.net/job/brazilian-portuguese-pt_br-translator-post-edit-a-plugin-readme-on-translate-wordpress-org/) and [German](https://jobs.wordpress.net/job/german-de_de-translator-post-edit-a-plugin-readme-on-translate-wordpress-org-110-strings/) translation briefs asked applicants for a quote and a delivery date. The [RSS](https://jobs.wordpress.net/feed/) supplied descriptions while the detail pages carried the explicit application action.
- [Freedom With Writing's public feed](https://www.freedomwithwriting.com/freedom/feed/) included repeated calls in successive editions. Its [December roundup](https://www.freedomwithwriting.com/freedom/uncategorized/29-calls-for-pitches-freelance-jobs-for-writers-3/) grouped paid opportunities by heading and linked to editor email instructions or publisher submission guides. Screening recent editions for payment, a route and recognizable deadlines produced 12 separate calls, nine by email and three using publisher forms.
- Email routes confirmed on [Crushing Colonialism](https://crushingcolonialism.org/call-for-submissions/), [MIT Technology Review](https://www.technologyreview.com/how-to-pitch-mit-technology-review/), [SICK](https://sickmagazine.org/submit), [Lakeer](https://lakeermag.com/submissions/) and [Ceramics Now](https://www.ceramicsnow.org/news/ceramics-now-announces-a-call-for-papers/). Eligibility, editorial remit, rights and requirements differ. SICK also asks for an equal opportunities form.
- [AFAR](https://www.afar.com/about/pitch-guidelines) directs all pitches through its form and asks writers to avoid individual editors' inboxes. [WEFT](https://www.weftmagazine.com/contribute-to-weft/) requests one proposal per form. [Art Jewelry Forum](https://artjewelryforum.org/original-content-submission/) links to an open proposal form.

### Inferences

- Treat editorial calls as opportunities to pitch. Acceptance and compensation depend on a publisher's decision and terms. The dates shown for this feed represent the roundup edition. A 14-day lifetime and earlier recognized deadline reduce exposure to expired calls. An unlisted workplace carries no guarantee of global eligibility.
- Check every route at the source before replying and preserve instructions about samples, audience, accepted media and subject lines. The adapter keeps the original directions reachable without collecting a separate contact database. A manually checked route only qualifies while the exact page appears in a recent call.
- For reproducibility run `node --test tests/freelance-boards.test.ts` offline. To check public output from the project root without writing to the database, run `node --use-env-proxy --input-type=module -e "import {freelanceBoards} from './server/freelance-boards.ts';for(const source of freelanceBoards){const jobs=await source.fetch();console.log(source.id,jobs.length,Object.groupBy(jobs.map(j=>j.contact),v=>v))}"`. Use sparingly and respect the normal 12-hour schedule.

### Gaps

- No messages were sent or submissions attempted. The checks establish published contact routes and do not verify identity, response likelihood or future availability. Deadlines with nonstandard wording or particular time zones can require manual review.

## Which apparent leads should remain outside the import?

### Takeaway

The presence of a freelance tag alone does not establish a direct application route, as seen on [ProBlogger](https://problogger.com/jobs/wpjobboard/xml/rss/). Access and reuse restrictions also matter for [ReliefWeb](https://reliefweb.int/robots.txt).

### Cited Findings

- [ProBlogger RSS](https://problogger.com/jobs/wpjobboard/xml/rss/) exposes job types. Two tested freelance listings asked visitors to register to apply, including [a ghostwriting project](https://problogger.com/jobs/job/action-mystery-series/) and [a cycling publication](https://problogger.com/jobs/job/long-term-seo-content-writer-for-cycling-review-and-comparison-platform-2/).
- [ReliefWeb](https://reliefweb.int/jobs) has Consultancy and Tender categories. Its [robots file](https://reliefweb.int/robots.txt) disallows crawling paths matching `/*/rss.xml`, and the [feed](https://reliefweb.int/jobs/rss.xml) asks readers to contact the originating source directly before reusing its material. See its [API guidance](https://reliefweb.int/help/api).
- [Python.org's public feed](https://www.python.org/jobs/feed/rss/) mixes project-based contracts, full-time jobs and roles with explicit restrictions on email applications.

### Inferences

- Leave ProBlogger and ReliefWeb as manual discovery resources pending a supported route. Keep Python.org in regular job search. Require explicit evidence in a specific project before classifying it as email contact.

### Gaps

- These checks do not establish which individual recruiters accept submissions outside registration or how many suitable opportunities an authenticated or authorized API integration might yield.
