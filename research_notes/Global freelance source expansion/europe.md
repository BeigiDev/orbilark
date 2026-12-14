# European and Central Asian freelance sources

## Which public feeds lead to a proposal?

### Takeaway

On 14 December 2026 a live check through the [European adapters](../../server/europe.ts) and normalizer returned 144 listings across six feeds. These were platform proposals. The publisher may require a sign-in, paid plan, verified account, formal tender response or agency status. The numbers describe one sample before cross-source deduplication.

### Cited Findings

| Market and feed                                                               | Sample accepted | What the publisher supplies                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------- | --------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ukraine · [Freelancehunt RSS](https://freelancehunt.com/en/projects.rss)      |              49 | Open projects, categories, links to bids and occasional title budgets. The feed explicitly allows use on aggregator sites. Its [Ukrainian edition](https://freelancehunt.com/ua/projects.rss) repeated the same project IDs.       |
| France · [Codeur RSS](https://www.codeur.com/projects.rss)                    |              33 | Descriptions include a budget and category header. [Project pages](https://www.codeur.com/projects) offer a proposal flow under [Codeur’s terms](https://www.codeur.com/pages/termes-et-conditions-d-utilisation).                 |
| France · [Graphiste Atom](https://graphiste.com/projects.atom)                |              25 | [Design briefs](https://graphiste.com/projects) include illustrations, packaging and visual identity. Use the original listing and check [site terms](https://graphiste.com/pages/terms/general).                                  |
| Bulgaria · [Freelance.bg RSS](https://freelance.bg/freelance-projects-bg.xml) |               8 | Bulgarian project excerpts carry local posting times. The [board](https://freelance.bg/) accepts offers on project pages.                                                                                                          |
| Italy · [Crebs RSS](https://crebs.it/wpjobboard/xml/rss/all/)                 |               2 | Mixed creative and development roles include a contract field, location, company and Italian expiry date. Only explicit freelance contracts qualify.                                                                               |
| Russia · [Workspace RSS](https://workspace.ru/tenders/rss/)                   |              27 | Digital services tenders include a service, submission deadline and budget. Review the [terms](https://workspace.ru/upload/terms_of_use.pdf) and [tender details](https://workspace.ru/tenders/) for agency eligibility and costs. |

### Inferences

Use the market as a discovery aid. The publisher's country alone gives no evidence of the buyer's residence, remote work or international eligibility. Keep the publisher's link and native currency. Use a single Freelancehunt edition to avoid counting the same buyer request once per locale. The English edition already supplies English text for many briefs.

These are rolling windows. Each sync polls one endpoint per publisher at four-hour intervals. A post falling off the first page can stay open. The adapter uses the published deadline for Workspace and Crebs, interpreted through the end of the calendar day in Moscow or Rome respectively. For the other feeds it uses a 14-day freshness window from publication. Run `node --test tests/europe.test.ts` to check dates, field extraction, redaction, link restrictions and exclusion of unsuitable entries offline.

### Gaps

Confirm the project remains open on the original site before spending proposal credits. Early closure, a filled role and a full set of client requirements may be visible only there. No bids were placed during verification. Accounts, payment eligibility, geography and translation accuracy require individual review.

## Which additional boards need more work?

### Takeaway

Candidate sites vary greatly in public access, freshness and who is offering services. Prioritize a current buyer request with a stable identifier, dated publication, permitted collection and a real reply route.

### Cited Findings

- [FL.ru robots directives](https://www.fl.ru/robots.txt) exclude RSS paths. [Domestika terms](https://www.domestika.org/es/terms) §§3.3–3.4 restrict automated collection. Keep both out of scheduled requests.
- The [German Freelancermap board](https://www.freelancermap.de/projekte) and [international board](https://www.freelancermap.com/projects) showed contracting work. The [German feed](https://www.freelancermap.de/feeds/projekte/int-international.xml) returned HTTP 404 in this check. [Section 11 of the terms](https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html) limits sharing with third parties. Verify permission for imports and external translations before adding the board.
- The sampled [Slovak Jaspravím feed](https://www.jaspravim.sk/rss) featured sellers. The [Portuguese Carga de Trabalhos feed](https://cargadetrabalhos.pt/feed/) surfaced editorial content. [Habr Freelance](https://freelance.habr.com/tasks) displayed a closure notice.
- [Useme in Poland](https://useme.com/pl/jobs/), [404Works in France](https://www.404works.com/fr/projects), [Brainville in the Nordics](https://www.brainville.com/), [Paslaugos in Lithuania](https://paslaugos.lt/) and [Free-Work](https://www.free-work.com/fr/tech-it/jobs) merit a separate check for dated, individually accessible assignments and syndication terms.

### Inferences

The next useful check is to compare sample buyer request URLs against their public index over multiple days and verify whether a login hides the proposal route. Exclude portfolios, provider directories and ordinary salaried openings.

### Gaps

[Freelance.kz](https://freelance.kz/) did not yield a verified current feed in this pass. The request to [Freelance.uz](https://freelance.uz/) failed during TLS negotiation. Check for an alternative official feed before retrying. Central Asia, the Caucasus, the Balkans and several smaller European markets still lack verified dedicated feeds in this adapter. International platforms may cover individual buyers in those markets.
