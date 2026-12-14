import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { employers } from '../server/employers.ts'

function readBoard(t: TestContext, id: string, payload: unknown) {
  const board = employers.find((source) => source.id === id)
  assert.ok(board)
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload))
  return board.fetch()
}

test('employer feeds have unique identifiers and use board snapshots', () => {
  assert.equal(new Set(employers.map((source) => source.id)).size, employers.length)
  assert.ok(employers.every((source) => source.complete && source.homepage.startsWith('https://')))
})

test('Ashby excludes direct-link-only postings and distinguishes hybrid and remote work', async (t) => {
  const post = {
    id: 'public',
    jobUrl: 'https://example.com/public',
    title: 'Editorial designer',
    location: 'Remote',
    address: { postalAddress: { addressCountry: 'US | EU' } },
    isListed: true,
    isRemote: true,
    workplaceType: 'Hybrid',
    employmentType: 'FullTime',
    compensation: { scrapeableCompensationSalarySummary: '$98K - $110K' },
  }
  const jobs = await readBoard(t, 'ashby-linear', {
    jobs: [
      post,
      { ...post, id: 'private', isListed: false },
      {
        ...post,
        id: 'other',
        workplaceType: null,
        shouldDisplayCompensationOnJobPostings: false,
        location: 'Paris',
        address: { postalAddress: { addressCountry: 'France' } },
        secondaryLocations: [{ location: 'Berlin', address: { addressCountry: 'Germany' } }],
      },
    ],
  })
  assert.deepEqual(
    jobs.map((job) => job.externalId),
    ['public', 'other'],
  )
  assert.equal(jobs[0].workplace, 'Hybrid')
  assert.equal(jobs[0].location, 'Remote; US | EU')
  assert.deepEqual(jobs[0].countries, ['US', 'EU'])
  assert.equal(jobs[0].salary, '$98K - $110K')
  assert.equal(jobs[1].workplace, undefined)
  assert.equal(jobs[1].salary, undefined)
  assert.deepEqual(jobs[1].countries, ['France', 'Germany'])
  assert.equal(jobs[1].location, 'Paris; Berlin')
})

const greenhouseJob = {
  id: 5,
  internal_job_id: 7,
  absolute_url: 'https://example.com/public',
  title: 'Artist',
  first_published: '2026-01-03T00:00:00Z',
  updated_at: '2026-11-08T00:00:00Z',
  application_deadline: '2027-01-05T00:00:00Z',
  location: { name: 'Home based - Worldwide' },
}

test('Greenhouse uses the post ID and original publication date and excludes prospect forms', async (t) => {
  const jobs = await readBoard(t, 'greenhouse-canonical', {
    jobs: [greenhouseJob, { ...greenhouseJob, id: 42, internal_job_id: null }],
    meta: { total: 2 },
  })
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].externalId, '5')
  assert.equal(jobs[0].postedAt, greenhouseJob.first_published)
  assert.equal(jobs[0].expiresAt, greenhouseJob.application_deadline)
  assert.equal(jobs[0].location, greenhouseJob.location.name)
})

test('an incomplete Greenhouse snapshot fails before any jobs can be closed', async (t) => {
  await assert.rejects(
    readBoard(t, 'greenhouse-gitlab', { jobs: [greenhouseJob], meta: { total: 5 } }),
    /Incomplete/,
  )
})

test('Lever preserves requirements, extra locations and hourly pay', async (t) => {
  const [job] = await readBoard(t, 'lever-ciandt', [
    {
      id: 'art',
      text: 'Artist',
      hostedUrl: 'https://example.com/jobs/art',
      country: 'BR',
      categories: {
        location: 'São Paulo',
        allLocations: ['São Paulo', 'Bogotá'],
        commitment: 'Part-time',
      },
      descriptionPlain: 'We need an artist.',
      lists: [{ text: 'Skills', content: '<li>Painting</li>' }],
      additionalPlain: 'Send samples.',
      workplaceType: 'remote',
      createdAt: Date.UTC(2026, 1, 1),
      salaryRange: { currency: 'BRL', min: 100, max: 125, interval: 'per-hour' },
    },
  ])
  assert.equal(job.location, 'São Paulo; Bogotá')
  assert.equal(job.employment, 'Part-time')
  assert.equal(job.workplace, 'Remote')
  assert.equal(job.salary, 'BRL 100–125 per-hour')
  assert.equal(job.postedAt, '2026-02-01T00:00:00.000Z')
  assert.deepEqual(job.countries, ['BR'])
  assert.match(job.description, /Skills.*Painting.*Send samples/s)
})

test('a malformed board cannot be mistaken for an empty response', async (t) => {
  await assert.rejects(readBoard(t, 'lever-ciandt', { message: 'Failed' }))
})

test('New direct feeds exclude talent sign-ups while preserving specific jobs and their IDs', async (t) => {
  const titles = [
    'Oyster Talent Community Sign Up',
    'Expression of Interest',
    'General Application',
    'Future Opportunities – Design',
    'UX Researcher',
  ]
  const result = await readBoard(t, 'ashby-oyster', {
    jobs: titles.map((title, i) => ({
      title,
      id: String(i),
      isListed: true,
      jobUrl: 'https://example.test/jobs/' + i,
    })),
  })
  assert.deepEqual(
    result.map((r) => [r.company, r.title, r.externalId]),
    [['Oyster', 'UX Researcher', '4']],
  )
})

test('Employer platform routes preserve board slugs and public links', async (t) => {
  const endpoints: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    endpoints.push(url)
    return Response.json({ jobs: [] })
  })
  const kraken = employers.find((e) => e.id === 'ashby-kraken.com')!
  const moniepoint = employers.find((e) => e.id === 'greenhouse-moniepoint')!
  await kraken.fetch()
  await moniepoint.fetch()
  assert.equal(moniepoint.homepage, 'https://job-boards.eu.greenhouse.io/moniepoint')
  assert.deepEqual(endpoints, [
    'https://api.ashbyhq.com/posting-api/job-board/kraken.com?includeCompensation=true',
    'https://boards-api.greenhouse.io/v1/boards/moniepoint/jobs?content=true',
  ])
})
