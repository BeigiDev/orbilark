# Additional hiring platforms

## Which platforms and employers add international work?

### Takeaway

On 13 December 2026, nine Workable widgets and six Recruitee careers feeds yielded 3,512 rows. The [adapters](../../server/partners.ts) reduced these to 1,329 posting IDs before cross-source deduplication and expiry checks. [Normalization](../../server/normalize.ts) classified 1,134 as remote, 56 as hybrid and none as worldwide. The largest contributor was [Pavago](https://apply.workable.com/api/v1/widget/accounts/pavago?details=true), a recruiter accounting for 990 remote postings. These are posting counts, and a recruiter can advertise on behalf of multiple clients.

### Cited Findings

The table gives the measured inputs and posting counts for each public endpoint. A new fetch can yield different numbers.

| Publisher and verified endpoint | Rows | Postings | Remote | Hybrid |
| --- | ---: | ---: | ---: | ---: |
| [SupportYourApp](https://apply.workable.com/api/v1/widget/accounts/supportyourapp?details=true) | 461 | 88 | 85 | 0 |
| [Learnlight](https://apply.workable.com/api/v1/widget/accounts/learnlight?details=true) | 7 | 5 | 4 | 1 |
| [RemoFirst](https://apply.workable.com/api/v1/widget/accounts/remofirst?details=true) | 78 | 14 | 14 | 0 |
| [Trinetix](https://apply.workable.com/api/v1/widget/accounts/trinetix?details=true) | 25 | 11 | 3 | 1 |
| [Euromonitor](https://apply.workable.com/api/v1/widget/accounts/euromonitor?details=true) | 68 | 58 | 16 | 0 |
| [payabl.](https://apply.workable.com/api/v1/widget/accounts/payabl?details=true) | 55 | 22 | 13 | 0 |
| [CloudFactory](https://apply.workable.com/api/v1/widget/accounts/cloudfactory?details=true) | 77 | 29 | 1 | 0 |
| [Whizz](https://apply.workable.com/api/v1/widget/accounts/whizz?details=true) | 51 | 46 | 1 | 0 |
| [Pavago](https://apply.workable.com/api/v1/widget/accounts/pavago?details=true) | 2,626 | 992 | 990 | 0 |
| [MailerLite](https://mailerlite.recruitee.com/api/offers/) | 4 | 4 | 4 | 0 |
| [CrazyGames](https://crazygames.recruitee.com/api/offers/) | 4 | 4 | 2 | 2 |
| [bunq](https://bunq.recruitee.com/api/offers/) | 21 | 21 | 1 | 20 |
| [Spread Group](https://spreadgroup.recruitee.com/api/offers/) | 6 | 6 | 0 | 6 |
| [Northwave Cyber Security](https://northwave.recruitee.com/api/offers/) | 20 | 20 | 0 | 17 |
| [Channable](https://channable.recruitee.com/api/offers/) | 9 | 9 | 0 | 9 |

- [SupportYourApp](https://apply.workable.com/supportyourapp/) advertised multilingual product support including Brazil, Malaysia and Argentina. [Whizz](https://apply.workable.com/whizz/) listed a customer service role in Nepal.
- [Euromonitor](https://apply.workable.com/euromonitor/) listed freelance market research in Cambodia and Indonesia. [RemoFirst](https://apply.workable.com/remofirst/) advertised an accounts payable position covering the Philippines, Egypt, Ukraine, Poland and Indonesia.
- [MailerLite](https://mailerlite.recruitee.com/api/offers/) exposed legal work with country options and pay bands. [Trinetix](https://apply.workable.com/trinetix/) listed architecture roles covering Poland, Spain and Portugal.

### Inferences

The main benefit outside recruitment agencies is stronger coverage of multilingual services, research, finance, legal work and European hybrid roles. The concentration in a single recruitment firm makes country and employer filtering particularly valuable.

### Gaps

Public posting IDs cannot establish the number of underlying vacancies or unique end clients. Country labels identify leads. They cannot establish employment eligibility or permission to work internationally.

## What are the provider constraints?

### Takeaway

Both interfaces returned public listings without credentials. Neither provided a snapshot total to verify completeness. The [adapters](../../server/partners.ts) therefore use a 12-hour refresh interval and the [rolling feed expiry policy](../../docs/operations.md#imports-and-search).

### Cited Findings

- [Workable's public widget for RemoFirst](https://apply.workable.com/api/v1/widget/accounts/remofirst?details=true) repeated a shortcode and job link for different hiring locations. The [adapter](../../server/partners.ts) groups those rows and preserves the public location list. Hidden locations are excluded.
- [Recruitee documents the careers endpoint](https://docs.recruitee.com/reference/offers). The [CrazyGames feed](https://crazygames.recruitee.com/api/offers/) showed both remote and hybrid flags on some posts. The adapter labels these hybrid and keeps location notes. It takes published offers only and preserves the original public careers URL.
- Further Workable discovery requests returned HTTP 429 during this check. Production requests should remain limited to the curated list. The [bounded client](../../server/http.ts) enforces a 24 MiB cap. [Pavago's widget](https://apply.workable.com/api/v1/widget/accounts/pavago?details=true) was already about 19 MiB.

### Inferences

Keep these feeds in the private dashboard, preserve publisher links and watch for size or rate errors in Sources. A failed parse leaves previously imported postings available under the ordinary retention policy.

### Gaps

The checks did not establish redistribution permission or a published maximum request rate for Workable. No applicant forms, accounts or credentials were used. Verify adapter behavior offline with `node --test tests/partners.test.ts` and the [fixtures](../../tests/partners.test.ts).
