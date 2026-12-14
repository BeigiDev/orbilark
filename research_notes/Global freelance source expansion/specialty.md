# Specialist freelance projects

## Where can writers and artists respond to a client?

### Takeaway

On 14 December 2026 a live sample through the [specialist adapters](../../server/specialProjects.ts) returned five creative projects with direct submission routes and four writing projects with platform applications. Two of the creative briefs explicitly said applicants could work from anywhere. No messages or applications were sent.

### Cited Findings

- [Work With Indies RSS](https://www.workwithindies.com/careers/rss.xml) mixes permanent and freelance roles and identifies the work location in each headline. The [board](https://www.workwithindies.com/) uses separate application buttons and site-wide contact links. The latter reach the publisher. Its [robots file](https://www.workwithindies.com/robots.txt) listed the sitemap.
- [ProBlogger’s active jobs feed](https://problogger.com/jobs/wpjobboard/xml/rss/?filter=active&hide_filled%5B0%5D=1) includes writing specialties and contract categories. The sampled [project pages](https://problogger.com/jobs/) required candidate registration to apply. The feed path was outside the [excluded paths](https://problogger.com/robots.txt).

### Inferences

Both adapters poll twice a day and require the publisher's explicit freelance tag. The writing adapter retains a short excerpt for up to 30 days. The creative adapter checks up to ten recent project pages at least one second apart. Only the listing's application button can identify email or a supported form host. External destinations stay on the original site. A dated deadline replaces the 30-day fallback, with date-only deadlines interpreted through the end of the UTC day. A missing or withdrawn project page closes the corresponding project. Run `node --test tests/specialProjects.test.ts` offline to verify these rules.

### Gaps

Confirm the project remains open, review the client’s payment terms and check any restrictions on AI-assisted writing before responding. An application button establishes a route, without verifying that the client reads replies or that the form remains open.

The [ProZ translation board](https://www.proz.com/translation-jobs/) returned HTTP 403. [TranslationDirectory](https://www.translationdirectory.com/translation_jobs.php), [IJNet opportunities](https://ijnet.org/en/opportunities) and [Coordination SUD](https://www.coordinationsud.org/espace-emploi/) still need a reliable way to distinguish dated paid commissions from membership content, grants and general vacancies. [Design Jobs Board](https://www.designjobsboard.com/) showed freelance roles and application links but the sampled cards lacked a reliable publication timestamp. Check a permitted detail feed with explicit dates before adding those boards.
