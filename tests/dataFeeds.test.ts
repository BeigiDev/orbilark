import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dataFeeds } from '../server/dataFeeds.ts'
import { employers } from '../server/employers.ts'
import { normalize } from '../server/normalize.ts'

function feed(id: string) {
  const source = dataFeeds.find((s) => s.id === id)
  assert.ok(source)
  return source
}

test('Research feeds are distinct public job boards and identify the correct regional site', () => {
  const combined = [...employers, ...dataFeeds]
  assert.equal(new Set(combined.map((s) => s.id)).size, combined.length)
  assert.equal(new Set(combined.map((s) => s.homepage.toLowerCase())).size, combined.length)
  assert.ok(dataFeeds.every((s) => s.homepage.startsWith('https://') && !s.vertical))
  assert.equal(
    feed('greenhouse-stabilityai').homepage,
    'https://job-boards.eu.greenhouse.io/stabilityai',
  )
  assert.equal(feed('ashby-openai').complete, false)
  assert.equal(feed('ashby-clickhouse').complete, true)
})

test('Filtered boards keep data and research roles plus every remote role with its restrictions', async (t) => {
  const jobs = [
    ['Analytics Engineer', 'Hybrid', 'Paris, France'],
    ['Business Intelligence Developer', 'OnSite', 'Lagos, Nigeria'],
    ['Quantitative Researcher', 'OnSite', 'Berlin, Germany'],
    ['Support Associate', 'Remote', 'Canada'],
    ['Account Manager', 'Remote', 'Worldwide'],
    ['Office Manager', 'OnSite', 'Canada'],
    ['Administrator', 'OnSite', 'London'],
    ['AI Safety Scientist', 'Remote', 'United Kingdom'],
    ['Financial Analyst', 'OnSite', 'Tokyo'],
    ['Product Designer', '', 'Worldwide'],
  ].map(([title, workplaceType, location], i) => ({
    title,
    location,
    workplaceType,
    isListed: i !== 7,
    id: String(i),
    jobUrl: 'https://example.test/positions/' + i,
  }))
  t.mock.method(globalThis, 'fetch', async () => Response.json({ jobs }))
  const rows = (await feed('ashby-openai').fetch()).map((row) => normalize(row)!)
  assert.deepEqual(
    rows.map((row) => row.externalId),
    ['0', '1', '2', '3', '4', '8', '9'],
  )
  assert.deepEqual(rows[3].countries, ['Canada'])
  assert.equal(rows[3].worldwide, false)
  assert.deepEqual(
    rows.filter((row) => row.worldwide).map((row) => row.externalId),
    ['4', '9'],
  )
  assert.equal(rows[0].workplace, 'Hybrid')
})

test('Filtered board requires a populated, structurally valid raw response before reporting zero matches', async (t) => {
  const board = feed('greenhouse-anthropic')
  const listing = {
    id: 1,
    internal_job_id: 1,
    title: 'Office Manager',
    absolute_url: 'https://example.test/job',
    location: { name: 'New York' },
  }
  const inputs = [
    { meta: { total: 1 }, jobs: [listing] },
    { jobs: [] },
    { meta: { total: 5 }, jobs: [listing] },
    { jobs: [{}] },
  ]
  t.mock.method(globalThis, 'fetch', async () => Response.json(inputs.shift()))
  assert.deepEqual(await board.fetch(), [])
  for (let i = 0; i < 3; i++) await assert.rejects(board.fetch())
})

test('DataCareer extracts employer, location and stable ID from recent verified items only', async (t) => {
  const item = (
    id: string,
    date: string,
    host = 'www.datacareer.de',
    place = 'Munich, Germany\n  Consulting GmbH',
  ) =>
    `<item><title>Data Scientist</title><link>https://${host}/job/${id}/slug/</link>
 <pubDate>${date}</pubDate><dc:creator>Consulting GmbH</dc:creator>
 <description>${place}\n  &lt;p&gt;Forecasting&lt;/p&gt;</description></item>`
  const today = new Date().toUTCString()
  const items = [
    item('471', today),
    item('471', today),
    item('472', today, 'www.datacareer.de', 'Unrelated text'),
    item('473', '2020-12-01'),
    item('474', 'invalid'),
    item('475', today, 'www.datacareer.de.example.test'),
  ]
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<rss><channel>' + items.join('') + '</channel></rss>'),
  )
  const rows = (await feed('datacareer-de').fetch()).map((row) => normalize(row)!)
  assert.deepEqual(
    rows.map((row) => row.externalId),
    ['471', '472'],
  )
  assert.equal(rows[0].company, 'Consulting GmbH')
  assert.equal(rows[0].location, 'Munich, Germany')
  assert.deepEqual(rows[0].countries, ['Germany'])
  assert.equal(rows[0].description, 'Forecasting')
  assert.equal(rows[1].location, '')
  assert.match(rows[1].description, /Unrelated text/)
})

test('DataCareer rejects a blocked, malformed or unrelated feed', async (t) => {
  const xml = ['<html>Login</html>', '<rss><channel><item><title>Analyst</title></item></channel></rss>']
  t.mock.method(globalThis, 'fetch', async () => new Response(xml.shift()))
  await assert.rejects(feed('datacareer-de').fetch(), /Missing/)
  await assert.rejects(feed('datacareer-de').fetch(), /Incomplete/)
})
