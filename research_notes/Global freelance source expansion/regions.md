# Consultancy opportunities outside technology

## Which organizations offer direct application forms?

### Takeaway

The [regional adapters](../../server/regions.ts) add consulting assignments from agricultural development and public health organizations. A 14 December 2026 check found five distinct forms. See [worldwide coverage](worldwide.md) for additional projects in Africa, Latin America and Oceania.

### Cited Findings

- [One Acre Fund](https://oneacrefund.org/vacancies/) advertised an agronomy consultancy in Kenya among staff openings on its [public Greenhouse board](https://boards-api.greenhouse.io/v1/boards/oneacrefund/jobs?content=true). Its listing ID links directly to the organization's vacancy page.
- [Evidence Action](https://apply.workable.com/evidence-action/) listed four distinct consulting application forms, including work in Liberia and Madagascar. The [public widget](https://apply.workable.com/api/v1/widget/accounts/evidence-action?details=true) sometimes lists the same application under several locations. It returned HTTP 429 on a repeat check. Allow the normal interval to elapse before retrying.

### Inferences

The adapters require a consulting or freelance title and an employer application route. They exclude generic staff positions, rosters and internships. Addresses in excerpts are masked. Visible job locations remain associated with a single form. A remote assignment can have geographic restrictions. Listings age out 60 days after publication or earlier when an explicit deadline is supplied. This is a local freshness limit. Check current availability on the employer's form. Run `node --test tests/regions.test.ts` to verify [synthetic examples](../../tests/regions.test.ts) offline.

### Gaps

- [Pacific Community procurement](https://www.spc.int/procurement) showed consultancy tenders in Samoa, Tuvalu, Vanuatu and the Marshall Islands. The sampled [Tuvalu notice](https://www.spc.int/procurement/tenders/consultancy-for-the-pacific-vision-for-adapted-crops-and-soil-pacs-value-0) linked application files and amendments. Verify individual eligibility and submission channels in those documents before enabling a feed.
- [Caribbean Development Bank](https://www.caribank.org/work-with-us/procurement/procurement-notices) advertised consultancy services alongside firm and works contracts. The sampled list lacked a reliable split for individual applicants. [IDB consultant jobs](https://jobs.iadb.org/go/Consultant-Jobs/9638500/) lacked usable job rows in the HTML response.
- [UNICEF consultant listings](https://jobs.unicef.org/jobs/search?employment_type_uids%5B%5D=5e0034186ff08753250dceb7a6e4cd03) offered Pacific and African projects. A sampled detail page contained a publication date and an application form. Its structured expiry extended past the visible deadline. The server importer received an HTTP 202 challenge, so this stays manual pending an authorized feed.
- [UNESCO](https://careers.unesco.org/search/?q=consultant) lists education projects in Peru and Senegal. [UNESCO terms](https://www.unesco.org/en/terms-use) restrict automated collection. [UNDP procurement](https://procurement-notices.undp.org/robots.txt) disallows crawling. [ReliefWeb terms](https://reliefweb.int/terms-conditions) restrict compilation. Obtain publisher permission before integrating these sources.
