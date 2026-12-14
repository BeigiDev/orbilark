import test from 'node:test'
import assert from 'node:assert/strict'
import { asia } from '../server/asia.ts'
import { normalize } from '../server/normalize.ts'

const feed = (id: string) => asia.find((s) => s.id === id)!
const now = Date.parse('2026-12-29T00:00:00Z')
const day = 86_400_000

test('Mostaql preserves Arabic titles, the publication time and only public brief text', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const card =
    '<tr class="project-row"><a href="https://mostaql.com/project/12-logo">تصميم شعار</a><time datetime="2026-12-28 15:10:00" itemprop="datePublished"></time><a class="details-url">تصميم شعار &amp; هوية test@example.test</a></tr>'
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(card + card + card.replace('mostaql.com', 'elsewhere.test')),
  )
  const rows = await feed('mostaql').fetch()
  assert.equal(rows.length, 1)
  const job = normalize(rows[0])!
  assert.equal(job.language, 'ar')
  assert.equal(job.contact, 'Platform')
  assert.equal(job.postedAt, '2026-12-28T15:10:00.000Z')
  assert.equal(job.worldwide, false)
  assert.deepEqual(job.countries, [])
  assert.match(job.description, /تصميم شعار & هوية/)
  assert.doesNotMatch(job.description, /example\.test/)
})

test('Khamsat uses the thread date and ignores fresh replies on stale requests', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const card =
    '<h3 class="row-name topic-title"><a href="/community/requests/14-voice">تعليق صوتي</a></h3><span class="when-wide"><time datetime="2026-12-28T01:00:00Z"></time></span><time datetime="2026-12-28T04:00:00Z"></time>'
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(card + card.replace('14-voice', '13-voice').replace('12-28', '11-01')),
  )
  const jobs = await feed('khamsat').fetch()
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].postedAt, '2026-12-28T01:00:00.000Z')
  assert.equal(jobs[0].contact, 'Reply')
  assert.equal(jobs[0].url, 'https://khamsat.com/community/requests/14-voice')
})

test('Coconala handles JST, New Year deadlines and projects closed ahead of schedule', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const card =
    '<div class="c-searchItemWrapper other"><a href="/requests/45"></a><div class="c-itemInfo_title"><a href="/requests/45">イラスト作成</a></div><div class="c-itemInfo_description">制作</div><span title="2026年12月28日 月曜日 06:35"></span><div class="c-itemTileLine_remainingDate isPC">（1月2日まで）</div></div>'
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        card +
          card
            .replaceAll('/45', '/46')
            .replace('remainingDate isPC', 'remainingFinished')
            .replace('（1月2日まで）', '募集終了'),
      ),
  )
  const closed = new Set<string>()
  const jobs = await feed('coconala').fetch(closed)
  assert.equal(jobs.length, 1)
  assert.deepEqual([...closed], ['46'])
  assert.equal(jobs[0].postedAt, '2026-12-27T21:35:00.000Z')
  assert.equal(jobs[0].expiresAt, '2027-01-02T15:00:00.000Z')
  assert.equal(jobs[0].market, 'Japan')
  assert.equal(jobs[0].language, 'ja')
})

test('Ponisha reads only the public Persian project search, skips expired bids and encodes slugs', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const row = {
    id: '45',
    title: 'تدوین ویدئو',
    slug: 'تدوین',
    description: '<p>فیلم</p>',
    skills: [{ title: 'Video' }],
    approved_at: now - day,
    bidding_closed_at: now + day,
    bidders: ['hidden'],
  }
  const queries = [
    {
      queryKey: ['search'],
      state: { data: { data: [row, { ...row, id: '46', bidding_closed_at: now }] } },
    },
  ]
  const page = JSON.stringify({ props: { pageProps: { dehydratedState: { queries } } } })
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<script id="__NEXT_DATA__">' + page + '</script>'),
  )
  const jobs = await feed('ponisha').fetch()
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].language, 'fa')
  assert.equal(jobs[0].url, 'https://ponisha.ir/project/45/' + encodeURIComponent('تدوین'))
  assert.deepEqual(jobs[0].tags, ['Video'])
  assert.doesNotMatch(JSON.stringify(jobs), /hidden/)
})

test('Belancer reads split preview frames and never displays hidden budgets or closed projects', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const row = {
    id: '1',
    slug: 'example',
    title: 'বই ডিজাইন',
    story_preview: 'Book design',
    status: 'live',
    published_at: '2026-12-24T11:00:00Z',
    closes_at: '2026-12-31T12:00:00Z',
    currency: 'BDT',
    budget_hidden: true,
    budget: { min_minor: 120000, max_minor: 400000 },
  }
  const items = [row, { ...row, id: '2', status: 'closed' }, { ...row, id: '3', budget_hidden: false }]
  const data = 'a:' + JSON.stringify(['$L', ['$', null, null, { initial: { list: { items } } }]])
  const script = (part: string) =>
    '<script>self.__next_f.push(' + JSON.stringify([1, part]) + ')</script>'
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(script(data.slice(0, 30)) + script(data.slice(30))),
  )
  const jobs = await feed('belancer').fetch()
  assert.deepEqual(
    jobs.map((j) => j.externalId),
    ['1', '3'],
  )
  assert.equal(jobs[0].salary, '')
  assert.equal(jobs[0].language, 'bn')
  assert.equal(jobs[1].salary, 'BDT 1,200–4,000')
})

test('WorkChest requires a project link, drops identity verification requests and uses relative dates', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const card =
    '<div class="jobsbox"><a href="https://workchest.com/project-detail/MTIz/brief">Apply Now</a><h3>Logo design</h3><strong>Posted: <b>2 days ago</b></strong><p>Logo for a bakery</p></div>'
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(card + card.replace('MTIz', 'MTI0').replace('Logo design', 'ID verification')),
  )
  const rows = await feed('workchest').fetch()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].postedAt, '2026-12-27T00:00:00.000Z')
  assert.equal(rows[0].market, 'Pakistan')
})

test('Regional marketplaces reject login or anti-bot pages instead of reporting successful empty syncs', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<div>Sign in</div>'))
  for (const source of asia) await assert.rejects(source.fetch(), /project cards/)
})
