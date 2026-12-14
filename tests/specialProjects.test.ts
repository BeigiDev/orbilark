import test from 'node:test'
import assert from 'node:assert/strict'
import { indieChannel, specialProjects } from '../server/specialProjects.ts'
import { normalize } from '../server/normalize.ts'

const now = Date.parse('2026-12-14T12:00:00Z')
const source = (id: string) => specialProjects.find((s) => s.id === id)!
const rss = (...items: string[]) => '<rss><channel>' + items.join('') + '</channel></rss>'
const writing =
  '<item><title>Social copywriter</title><link>https://problogger.com/jobs/job/copywriter/</link><description>Send samples and rates to owner@example.test.</description><pubDate>11 Dec 2026 00:00:00 GMT</pubDate><category>Freelance</category><category>Copywriting</category></item>'
const game =
  '<item><title>Example is hiring a 2D Artist to work from United Kingdom</title><link>https://www.workwithindies.com/careers/example-2d-artist</link><description>Draw landscapes. Tags: [Art &amp; Animation] [Freelance]</description><pubDate>11 Dec 2026 00:00:00 GMT</pubDate></item>'

test('ProBlogger keeps fresh freelance jobs on the platform and redacts contact info', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const body = rss(
    writing,
    writing,
    writing.replace('copywriter/', 'other/').replace('Freelance', 'Contract'),
    writing.replace('copywriter/', 'old/').replace('Dec', 'Oct'),
    writing.replace('copywriter/', 'bad/').replace('Send', 'Unpaid'),
  )
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  const rows = await source('problogger').fetch()
  assert.equal(rows.length, 1)
  const job = normalize(rows[0])!
  assert.equal(job.contact, 'Platform')
  assert.equal(job.category, 'Writing')
  assert.equal(job.worldwide, false)
  assert.doesNotMatch(job.description, /@/)
})
test('Specialist feeds fail visibly on markup changes', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Unavailable</html>'))
  await assert.rejects(source('problogger').fetch(), /Missing specialist/)
})
test('Only an application button can identify an indie email or known form host', () => {
  const button = (url: string) => '<a href="' + url + '" id="apply-bottom">Apply</a>'
  assert.equal(indieChannel(button('mailto:publisher@example.test?subject=work')), 'Email')
  assert.equal(indieChannel(button('https://forms.gle/project-id')), 'Form')
  assert.equal(indieChannel(button('https://forms.gle.other.test/application')), undefined)
  assert.equal(
    indieChannel('<footer><a href="mailto:contact@example.test">Contact</a></footer>'),
    undefined,
  )
})
test('Indie project lookup stays on the board, respects location and avoids duplicate requests', async (t) => {
  t.mock.method(Date, 'now', () => now)
  const xml = rss(
    game,
    game,
    game.replace('www.workwithindies.com', 'other.test'),
    game.replace('example-2d', 'other-2d').replace('Freelance', 'Full-Time'),
  )
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    return new Response(
      url.endsWith('.xml')
        ? xml
        : '<script>{"validThrough":"2027-01-03"}</script><a id="apply-bottom" href="https://forms.gle/apply-form">Apply</a>',
    )
  })
  const rows = await source('work-with-indies').fetch()
  assert.equal(calls.length, 2)
  assert.equal(calls[1], 'https://www.workwithindies.com/careers/example-2d-artist')
  assert.equal(rows.length, 1)
  const job = normalize(rows[0])!
  assert.equal(job.title, '2D Artist')
  assert.equal(job.company, 'Example')
  assert.equal(job.description, 'Draw landscapes.')
  assert.equal(job.category, 'Design')
  assert.equal(job.contact, 'Form')
  assert.equal(job.expiresAt, '2027-01-03T23:59:59.000Z')
  assert.equal(job.worldwide, false)
  assert.deepEqual(job.countries, ['United Kingdom'])
  assert.doesNotMatch(JSON.stringify(job), /apply-form/)
})

test('A withdrawn indie project closes only its stable identifier', async (t) => {
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.endsWith('.xml') ? new Response(rss(game)) : new Response(null, { status: 410 }),
  )
  const closed = new Set<string>()
  assert.deepEqual(await source('work-with-indies').fetch(closed), [])
  assert.deepEqual([...closed], ['example-2d-artist'])
})
