import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { boards } from '../server/boards.ts'
import { normalize } from '../server/normalize.ts'

function board(name: string) {
  const match = boards.find((source) => source.id === name)
  assert.ok(match)
  return match
}

function feed(t: TestContext, body: unknown) {
  return t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(typeof body === 'string' ? body : JSON.stringify(body)),
  )
}

const link = 'https://example.org/jobs/42'
const rss = (item: string) =>
  '<rss><channel><item><link>' + link + '</link>' + item + '</item></channel></rss>'

test('Himalayas preserves exact attribution URLs, units, expiry, overlap and timezone restrictions', async (t) => {
  const url = link + '?utm_source=api'
  const job = {
    title: 'Engineer',
    guid: link,
    companyName: 'Test',
    applicationLink: url,
    minSalary: 42,
    maxSalary: 55,
    salaryPeriod: 'hourly',
    currency: 'EUR',
    expiryDate: 1798761600,
    locationRestrictions: [],
    timezoneRestrictions: [5.5, 6],
  }
  const requests = feed(t, { jobs: [job, { ...job, guid: link + '/open', timezoneRestrictions: [] }] })
  const jobs = await board('himalayas').fetch()
  assert.equal(requests.mock.calls.length, 2)
  assert.equal(jobs.length, 2)
  const restricted = normalize(jobs[0])!
  assert.equal(restricted.url, url)
  assert.equal(restricted.salary, 'EUR 42–55 hourly')
  assert.equal(restricted.expiresAt, '2027-01-01T00:00:00.000Z')
  assert.match(restricted.location, /5\.5/)
  assert.equal(restricted.worldwide, false)
  assert.equal(normalize(jobs[1])!.worldwide, true)
})

test('Remote OK skips the notice, collapses duplicate ids and avoids claiming zero pay', async (t) => {
  const listing = {
    id: 100,
    position: 'Developer',
    company: 'Test',
    url: link,
    salary_min: 0,
    salary_max: 0,
  }
  feed(t, [{ legal: 'credit the board' }, listing, listing])
  const jobs = await board('remoteok').fetch()
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].salary, '')
  assert.equal(jobs[0].externalId, '100')
})

test('Remotive keeps its link and location and parses timestamps consistently', async (t) => {
  feed(t, {
    jobs: [
      {
        id: 42,
        company_name: 'Test',
        title: 'Developer',
        url: link,
        candidate_required_location: 'Canada',
        job_type: 'part_time',
        publication_date: '2026-03-19T13:00:01',
      },
    ],
  })
  const job = normalize((await board('remotive').fetch())[0])!
  assert.equal(job.employment, 'Part-time')
  assert.equal(job.postedAt, '2026-03-19T13:00:01.000Z')
  assert.equal(job.url, link)
  assert.deepEqual(job.countries, ['Canada'])
  assert.ok(board('remotive').intervalHours >= 6)
})

test('Jobicy maps nested metadata and uses its unified endpoint', async (t) => {
  const request = feed(t, {
    jobs: [
      {
        id: 42,
        companyName: 'Test',
        url: link,
        jobTitle: 'Editor',
        jobType: ['Full-Time'],
        jobGeo: 'UK',
        jobLevel: 'Senior',
        salaryMax: 95000,
        salaryCurrency: 'GBP',
        salaryPeriod: 'yearly',
      },
    ],
  })
  const job = normalize((await board('jobicy').fetch())[0])!
  assert.equal(new URL(String(request.mock.calls[0].arguments[0])).pathname, '/api/jobs')
  assert.equal(job.salary, 'GBP Up to 95,000 yearly')
  assert.equal(job.employment, 'Full-time')
  assert.deepEqual(job.countries, ['United Kingdom'])
})

test('Arbeitnow regional feeds preserve remote flags without inferring global eligibility', async (t) => {
  feed(t, {
    data: [
      {
        slug: '42',
        company_name: 'Test',
        url: link,
        title: 'Engineer',
        remote: true,
        created_at: 1798761600,
      },
    ],
  })
  for (const id of ['arbeitnow', 'arbeitnow-uk']) {
    const job = normalize((await board(id).fetch())[0])!
    assert.equal(job.workplace, 'Remote')
    assert.equal(job.worldwide, false)
    assert.equal(job.postedAt, '2027-01-01T00:00:00.000Z')
  }
})

test('We Work Remotely prefers a specific country over a broad region and retains title punctuation', async (t) => {
  feed(
    t,
    rss(
      '<title>Test: Engineer: Storage</title><country>🇨🇦 Canada</country><region>Anywhere in the World</region><expires_at>Wed, 09 Dec 2026 15:54:32 +0000</expires_at>',
    ),
  )
  const job = normalize((await board('weworkremotely').fetch())[0])!
  assert.equal(job.title, 'Engineer: Storage')
  assert.equal(job.worldwide, false)
  assert.deepEqual(job.countries, ['Canada'])
  assert.equal(job.expiresAt, '2026-12-09T15:54:32.000Z')
})

test('Python RSS separates the last comma and first line, leaving unknown dates blank', async (t) => {
  feed(
    t,
    rss(
      '<title>Engineer, Storage, Test</title><description>Remote, United States\n&lt;p&gt;Build tools&lt;/p&gt;</description>',
    ),
  )
  const job = normalize((await board('python').fetch())[0])!
  assert.equal(job.company, 'Test')
  assert.equal(job.title, 'Engineer, Storage')
  assert.equal(job.description, 'Build tools')
  assert.equal(job.postedAt, '')
  assert.equal(job.workplace, 'Remote')
  assert.ok(job.tags.includes('Python'))
})

test('FOSS Jobs parses location and contract from structured title and markup', async (t) => {
  feed(
    t,
    rss(
      '<title>[Part-time] Engineer at Test</title><description><![CDATA[<strong>Location:</strong> Remote, Germany<br />]]></description>',
    ),
  )
  const job = normalize((await board('fossjobs').fetch())[0])!
  assert.equal(job.company, 'Test')
  assert.equal(job.employment, 'Part-time')
  assert.deepEqual(job.countries, ['Germany'])
})

test('Real Work From Anywhere respects explicit regional qualifiers', async (t) => {
  feed(t, rss('<title><![CDATA[Engineer (APAC) at Test]]></title><author>Test</author>'))
  const job = normalize((await board('realworkfromanywhere').fetch())[0])!
  assert.equal(job.title, 'Engineer (APAC)')
  assert.equal(job.worldwide, false)
})

test('Unexpected XML declarations fail before parsing', async (t) => {
  feed(t, '<!DOCTYPE rss><rss/>')
  await assert.rejects(board('python').fetch(), /Unexpected XML declaration/)
})

test('Unexpected JSON envelopes fail before import', async (t) => {
  feed(t, { status: 'unauthorized' })
  await assert.rejects(board('jobicy').fetch(), /Missing board listings/)
})

test('Real Work From Anywhere retains the newest copy and distinct descriptions', async (t) => {
  function item(id: string, text: string, day: number) {
    return `<item><title>Developer at Test</title><link>${link}/${id}</link>
      <author>Test</author><description>${text}</description><pubDate>2026-04-0${day}T08:00:00Z</pubDate></item>`
  }
  feed(
    t,
    `<rss><channel>
    ${item('older', 'Build dashboards', 1)}
    ${item('newer', 'Build dashboards', 2)}
    ${item('other', 'Write documentation', 2)}
  </channel></rss>`,
  )
  const jobs = await board('realworkfromanywhere').fetch()
  assert.deepEqual(
    jobs.map((j) => j.url),
    [link + '/newer', link + '/other'],
  )
})
