# Public freelance communities

## Where can an independent contractor reach a client?

### Takeaway
Blender Artists and McNeel had current, paid client requests on 14 December 2026. A category label alone can be misleading. A forum project can also carry residency restrictions even when advertised as remote. [Blender Paid Work](https://blenderartists.org/c/53) · [McNeel Jobs & Portfolios](https://discourse.mcneel.com/c/35) · [Restricted example](https://blenderartists.org/t/1660012)

### Cited Findings
- Blender Artists separates paid work from volunteer, deferred and royalty arrangements and asks authors to mark filled work as solved. [Rules](https://blenderartists.org/t/294130) · [Paid category](https://blenderartists.org/c/53.json) · [Terms](https://blenderartists.org/tos)
- Examples include a Blender and Python project with two separately priced deliverables, a paid video assignment requesting pricing and samples, ongoing game advertising with a per-concept rate, and a remote contractor project for US residents requiring a private message. [Blender and Python](https://blenderartists.org/t/1660054) · [Video production](https://blenderartists.org/t/1658211) · [Advertising](https://blenderartists.org/t/1659499) · [Remote restriction](https://blenderartists.org/t/1660012)
- McNeel explicitly allows both client requests and designers' portfolios in one category. The first page included a paid request inviting a forum reply or private message, a modeling brief inviting replies and email, a request for a freelance modeler, and a venture offering paid project work among several forms of engagement. [Rules](https://discourse.mcneel.com/t/11264) · [Terms](https://discourse.mcneel.com/tos) · [Reply or message](https://discourse.mcneel.com/t/225687) · [Reply or email](https://discourse.mcneel.com/t/225374) · [Freelancer requested](https://discourse.mcneel.com/t/225180) · [Project or founding role](https://discourse.mcneel.com/t/225211)
- The three.js Jobs category directs portfolio promotion elsewhere, but the latest open topics were dominated by “for hire” posts. The Arduino consultancy board also hosts general product discussion. Neither yielded a qualifying lead in the initial check. [three.js rules](https://discourse.threejs.org/t/187) · [three.js category](https://discourse.threejs.org/c/9.json) · [three.js terms](https://discourse.threejs.org/tos) · [Arduino category](https://forum.arduino.cc/c/42.json) · [Arduino terms](https://forum.arduino.cc/tos) · [Example discussion](https://forum.arduino.cc/t/1470280)
- Each of these four sites disallows automated access to category RSS in robots.txt. Orbilark uses public category and topic JSON. [Blender](https://blenderartists.org/robots.txt) · [McNeel](https://discourse.mcneel.com/robots.txt) · [three.js](https://discourse.threejs.org/robots.txt) · [Arduino](https://forum.arduino.cc/robots.txt)

### Inferences
- A public thread allows a contractor to read the client's words before responding. An open thread supports a potential public reply. Some clients explicitly request private messages or email instead. Prefer the route requested by the author. A forum account and sufficient privileges may be needed. [Message example](https://blenderartists.org/t/1660012) · [Email example](https://discourse.mcneel.com/t/225374)
- Keep extracts short and point to the source for contact details. Recheck terms before any public redistribution.

### Gaps
- No messages were sent. The client's identity, willingness to respond, ongoing availability, final rate and payment reliability remain unverified. A forum username and a company are different things. Category pages change with every reply, so observed counts vary.

## How can we avoid irrelevant or closed leads?

### Takeaway
Read the first post, check for paid work and a client request, and look for solved markers and closed topics. [Blender rules](https://blenderartists.org/t/294130) · [McNeel category](https://discourse.mcneel.com/c/35.json)

### Cited Findings
- A McNeel post whose title suggested a request actually advertised a provider's availability. A different post described a referral bonus for recruiting a staff role. Neither amount nor title alone establishes a freelance budget. [Provider example](https://discourse.mcneel.com/t/225164) · [Referral example](https://discourse.mcneel.com/t/225368)
- Inactive boards were also checked. Coda Requests & Gigs, Wappler Jobs and PsychoPy Jobs lacked qualifying activity in this 30-day window. [Coda](https://community.coda.io/c/40.json) · [Wappler](https://community.wappler.io/c/43.json) · [PsychoPy](https://discourse.psychopy.org/c/13.json)

### Inferences
- The [forum importer](../../server/freelance-forums.ts) checks one category page every 12 hours and reads up to ten recent topics with pauses between requests. It extracts only the author's first post, strips common contact details and uses stable numeric topic IDs. Paid Work is a strong signal in Blender Artists. Mixed categories require additional textual cues. The adapter reports explicit closures to ingestion and expires projects after 30 days.

### Gaps
- A listing that falls off the first page before it closes may stay visible until the cutoff. The heuristics work best in English. A changed title, unrecognized rate, unusual contact instructions or understated budget can lead to missing or incorrectly labeled opportunities. Check the linked post before responding.

## Which boards warrant manual browsing?

### Takeaway
These communities have useful requests, but their published terms restrict automated monitoring for private search. Keep links for individual browsing. [Make](https://community.make.com/tos) · [n8n](https://community.n8n.io/tos) · [Discourse Meta](https://meta.discourse.org/tos) · [Babylon.js](https://forum.babylonjs.com/tos)

### Cited Findings
- [Make Hire Help](https://community.make.com/c/74) separates clients seeking help from providers offering services. Follow each brief's directions. Make explicitly disclaims vetting and involvement in agreements. [Category rules](https://community.make.com/t/96837)
- [n8n Jobs](https://community.n8n.io/c/jobs/13) requires an email, form or explicit invitation to direct message. Brand-new accounts may need to read topics first. The rules ask applicants to use private messages only when invited and to follow the specified method. [Application rules](https://community.n8n.io/t/941)
- [Discourse Marketplace](https://meta.discourse.org/c/marketplace/14) requires public solicitation unless private solicitation is explicitly allowed in the profile or marketplace post. [Marketplace rules](https://meta.discourse.org/t/5425)
- [Babylon.js Service Offers and Requests](https://forum.babylonjs.com/c/10) mixes requests and provider promotions. Check the title and author's contact preference. [Request example](https://forum.babylonjs.com/t/65156)

### Inferences
- These are manual discovery links. Keep them separate from imported results and counts.

### Gaps
- No publisher permissions for automated monitoring were sought or granted. Reassess after an explicit policy change or a published integration agreement.
