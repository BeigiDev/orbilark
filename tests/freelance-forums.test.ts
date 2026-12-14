import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { forumSources } from '../server/freelance-forums.ts'
import { normalize } from '../server/normalize.ts'

const blender = forumSources.find((s) => s.id === 'forum-blender-artists')!
const rhino = forumSources.find((s) => s.id === 'forum-mcneel')!
const posted = new Date(Date.now() - 86400000).toISOString()
const topic = (id: number, title: string, category_id = 53) => ({
  id,
  title,
  created_at: posted,
  category_id,
  visible: true,
  closed: false,
  archived: false,
})
function feed(t: TestContext, topics: ReturnType<typeof topic>[], bodies: Record<number, string>) {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    if (url.includes('/c/')) return Response.json({ topic_list: { topics } })
    const topic = topics.find((item) => url.endsWith('/' + item.id + '.json'))!
    const posts = [
      { topic_id: topic.id, post_number: 1, cooked: bodies[topic.id] },
      { topic_id: topic.id, post_number: 2, cooked: 'Email me instead at user@example.org' },
    ]
    return Response.json({ ...topic, post_stream: { posts } })
  })
  return calls
}

test('Forum projects use only the first post, preserve regional limits and expire after 30 days', async (t) => {
  const calls = feed(t, [topic(1, 'Remote animation project'), topic(2, 'Paid modelling contract')], {
    1: '<p>Freelance work. US residents only. Send a private message with a sample.</p><blockquote>Email previous@example.org</blockquote>',
    2: '<p>Please email your portfolio to artist&#64;example.org. Budget $45/hour.</p>',
  })
  const raw = await blender.fetch()
  assert.equal(raw.length, 2)
  assert.equal(raw[0].contact, 'Message')
  assert.equal(raw[1].contact, 'Email')
  assert.doesNotMatch(JSON.stringify(raw), /example\.org/)
  assert.equal(raw[1].salary, '$45/hour')
  assert.equal(raw[0].url, 'https://blenderartists.org/t/1')
  assert.equal(raw[0].expiresAt, new Date(Date.parse(posted) + 30 * 86400000).toISOString())
  assert.deepEqual(calls, [
    'https://blenderartists.org/c/53.json',
    'https://blenderartists.org/t/1.json',
    'https://blenderartists.org/t/2.json',
  ])
  const first = normalize(raw[0])!
  assert.equal(first.workplace, 'Remote')
  assert.deepEqual(first.countries, ['United States'])
  assert.equal(first.worldwide, false)
  assert.equal(first.employment, 'Freelance')
})

test('Healthy forum pages can have no clients and report explicit closures without requesting details', async (t) => {
  const topics = [
    topic(1, 'For hire — freelance developer'),
    topic(2, '[REV-SHARE] Looking for an artist'),
    { ...topic(3, 'Build an animation'), closed: true },
    { ...topic(4, 'Design help'), tags: [{ slug: 'solved' }] },
    { ...topic(5, 'Unlisted'), visible: false },
    topic(6, '[FILLED] Paid brief'),
    { ...topic(7, 'Old project'), created_at: '2016-12-01T10:00:00Z' },
    topic(8, 'A volunteer category', 54),
    { ...topic(9, 'Untrusted ID'), id: 'https://example.test' },
  ]
  const calls = feed(t, topics as ReturnType<typeof topic>[], {})
  const closed = new Set<string>()
  assert.deepEqual(await blender.fetch(closed), [])
  assert.deepEqual([...closed], ['3', '4', '5', '6'])
  assert.equal(calls.length, 1)
  assert.equal(blender.allowEmpty, true)
  assert.equal(blender.complete, undefined)
})

test('Mixed categories require hiring and paid cues, reject promotions and referral bonuses', async (t) => {
  const topics = [
    'Help with CAD',
    'Need a CAD designer',
    'I have a team',
    'Technical staff',
    'Paid project',
  ].map((title, i) => topic(i + 1, title, 35))
  feed(t, topics, {
    1: 'Looking for a freelance designer to create a model. No DMs, reply here.',
    2: 'I am looking for someone to volunteer for a hobby project.',
    3: 'My portfolio is here. I am available for paid freelance work.',
    4: 'We are hiring new staff and offering a $20,000 referral bonus.',
    5: 'Looking for a contractor. Update, position has been filled.',
  })
  const closed = new Set<string>()
  const rows = await rhino.fetch(closed)
  assert.deepEqual(
    rows.map((row) => [row.externalId, row.contact]),
    [['1', 'Reply']],
  )
  assert.deepEqual([...closed], ['5'])
})
test('Malformed category lists fail instead of appearing empty', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ topic_list: { topics: [null, {}] } }))
  await assert.rejects(blender.fetch(), /No valid topics/)
})
