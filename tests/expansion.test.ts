import { test } from 'node:test'
import assert from 'node:assert/strict'
import { community } from '../server/community.ts'
import { sources } from '../server/registry.ts'
import { boards } from '../server/boards.ts'
import { getText } from '../server/http.ts'
import { normalize } from '../server/normalize.ts'

test('The full catalog has unique IDs and stable source URLs', () => {
  assert.equal(sources.length, new Set(sources.map((s) => s.id)).size)
  for (const s of sources) {
    assert.equal(new URL(s.homepage).protocol, 'https:')
    assert.ok(s.intervalHours >= 3)
  }
})
test('Hiring thread uses top-level employer posts and avoids repeating contact addresses', async (t) => {
  const created_at = new Date().toISOString()
  const post = {
    type: 'comment',
    id: 111,
    author: 'studio',
    parent_id: 101,
    created_at,
    text: 'Studio | Product Engineer | REMOTE (Canada)<p>Apply at jobs@example.test',
  }
  const payloads = [
    {
      hits: [
        {
          objectID: '101',
          author: 'whoishiring',
          title: 'Ask HN: Who is hiring? (May 2027)',
          created_at,
        },
      ],
    },
    {
      id: 101,
      children: [
        post,
        { ...post, parent_id: 111 },
        { ...post, created_at: '2000-01-01' },
        { ...post, text: 'Can you hire anywhere?' },
        { ...post, text: post.text + '<p>Position closed.' },
      ],
    },
  ]
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(payloads.shift()))
  const result = await community[0].fetch()
  assert.equal(mock.mock.calls.length, 2)
  assert.equal(result.length, 1)
  const listing = normalize(result[0])!
  assert.equal(listing.url, 'https://news.ycombinator.com/item?id=111')
  assert.equal(listing.title, 'Product Engineer')
  assert.equal(listing.company, 'Studio')
  assert.equal(listing.workplace, 'Remote')
  assert.equal(listing.worldwide, false)
  assert.doesNotMatch(listing.description, /@/)
  assert.ok(Date.parse(listing.expiresAt) > Date.now())
})
test('Worldwide pagination keeps first-page IDs and stops after a short final page', async (t) => {
  const batch = Array.from({ length: 20 }, (_, i) => ({
    guid: String(i),
    title: 'Engineer',
    companyName: 'Studio',
    applicationLink: 'https://example.test/jobs/' + i,
  }))
  const pages = [batch.slice(0, 1), batch, [batch[0], { ...batch[0], guid: 'another' }]]
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url)
    return Response.json({ jobs: pages.shift() })
  })
  const result = await boards.find((s) => s.id === 'himalayas')!.fetch()
  assert.equal(result.length, 21)
  assert.equal(urls.length, 3)
  assert.match(urls[2], /worldwide=true.*page=2/)
})
test('Rate-limited hosts pause new requests without blocking other publishers', async (t) => {
  const requests = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('rate limit', { status: 429, headers: { 'retry-after': '120' } }),
  )
  await assert.rejects(getText('https://limited.example.test/a'), /429/)
  await assert.rejects(getText('https://limited.example.test/b'), /429/)
  await assert.rejects(getText('https://different.example.test/a'), /429/)
  assert.equal(requests.mock.calls.length, 2)
})
