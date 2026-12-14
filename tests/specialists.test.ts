import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { specialists } from '../server/specialists.ts'
import { normalize } from '../server/normalize.ts'

const recent = new Date().toUTCString()
const xml = (items: string[]) =>
  '<rss><channel>' +
  items
    .map(
      (item, i) =>
        '<item><link>https://example.test/jobs/' +
        i +
        '</link><pubDate>' +
        recent +
        '</pubDate>' +
        item +
        '</item>',
    )
    .join('') +
  '</channel></rss>'
function feed(t: TestContext, body: string) {
  return t.mock.method(globalThis, 'fetch', async () => new Response(body))
}
async function load(id: string) {
  const source = specialists.find((s) => s.id === id)!
  return (await source.fetch()).map((job) => normalize(job)!)
}

test('Rolling specialist feeds retain attribution and drop frozen and undated listings', async (t) => {
  const url = 'https://example.test/1?ref=board'
  const row = {
    title: 'Java Developer',
    company_name: 'Studio',
    location: 'Canada',
    tags: 'java, kotlin',
    description: 'Build tools.',
    url,
    pub_date: recent,
  }
  feed(
    t,
    JSON.stringify([
      row,
      { ...row, url: url + 'b', pub_date: '1999-12-01' },
      { ...row, url: url + 'c', pub_date: '' },
    ]),
  )
  const jobs = await load('workingnomads')
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].url, url)
  assert.equal(jobs[0].worldwide, false)
  assert.ok(jobs[0].tags.some((tag) => tag.toLowerCase() === 'kotlin'))
})

test('Jobspresso and RemotoJob preserve full text, country constraints and company names', async (t) => {
  const mock = feed(
    t,
    xml([
      '<title>Designer</title><dc:creator><![CDATA[Studio<br>⚲&nbsp;Canada]]></dc:creator><description>Summary</description><content:encoded><![CDATA[<p>Full description</p>]]></content:encoded>',
    ]),
  )
  const [jp] = await load('jobspresso')
  assert.equal(jp.company, 'Studio')
  assert.deepEqual(jp.countries, ['Canada'])
  assert.equal(jp.description, 'Full description')
  mock.mock.mockImplementation(
    async () =>
      new Response(
        xml([
          '<title>Writer</title><content:encoded><![CDATA[<p><strong>Libro</strong> busca <strong>Writer</strong> para trabajar en remoto (Remote (United States)).</p>]]></content:encoded>',
        ]),
      ),
  )
  const [sp] = await load('remotojob')
  assert.equal(sp.company, 'Libro')
  assert.deepEqual(sp.countries, ['United States'])
  assert.equal(sp.worldwide, false)
})

test('NoDesk omits unconfirmed global eligibility, and explicit cryptocurrency restrictions override a broad label', async (t) => {
  feed(
    t,
    xml([
      '<title>Sales at Scale at Studio</title>',
      '<title>Lead (Americas) at Example</title><description>100% remote with no geographical restrictions.</description>',
      '<title>Lead at World</title><description>100% remote with no geographical restrictions.</description>',
    ]),
  )
  const [role] = await load('nodesk')
  assert.equal(role.company, 'Studio')
  assert.equal(role.title, 'Sales at Scale')
  assert.equal(role.worldwide, false)
  const [, limited, global] = await load('cryptocurrencyjobs')
  assert.equal(limited.worldwide, false)
  assert.equal(limited.location, 'Americas')
  assert.equal(global.worldwide, true)
})

test('DjangoJobs uses structured fields and keeps hybrid separate from remote', async (t) => {
  feed(
    t,
    xml([
      '<title>Engineer at Example</title><job:company>Example</job:company><job:work_mode>hybrid</job:work_mode><job:location>Location not specified</job:location><category>Django</category><description>Remote or hybrid</description>',
    ]),
  )
  const [job] = await load('djangojobs')
  assert.equal(job.title, 'Engineer')
  assert.equal(job.workplace, 'Hybrid')
  assert.equal(job.location, '')
  assert.equal(job.worldwide, false)
  assert.ok(job.tags.includes('Django'))
})

test('MyJobMag removes roundups and preserves regional scope, Berlin extracts the company', async (t) => {
  const mock = feed(
    t,
    xml([
      '<title>Fresh Jobs at Studio</title>',
      '<title>Analyst at Factory</title><description>Weâ\u0080\u0099re hiring</description>',
    ]),
  )
  for (const [code, country] of [
    ['za', 'South Africa'],
    ['ng', 'Nigeria'],
    ['ke', 'Kenya'],
  ]) {
    const jobs = await load('myjobmag-' + code)
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].description, 'We’re hiring')
    assert.deepEqual(jobs[0].countries, [country])
    assert.equal(jobs[0].workplace, 'Unspecified')
  }
  mock.mock.mockImplementation(
    async () =>
      new Response(
        xml([
          '<title>Developer // Studio</title><category>Engineering</category><category>React</category>',
        ]),
      ),
  )
  const [job] = await load('berlinstartupjobs')
  assert.equal(job.company, 'Studio')
  assert.deepEqual(job.countries, ['Germany'])
  assert.ok(job.tags.includes('React'))
})

test('Malformed and unrelated content fails closed', async (t) => {
  const mock = feed(t, xml(['<title>Unrelated article</title>']))
  await assert.rejects(load('nodesk'), /Incomplete board listings/)
  mock.mock.mockImplementation(async () => new Response('<!DOCTYPE html><html></html>'))
  await assert.rejects(load('remotojob'), /Unexpected XML/)
})
