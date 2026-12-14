import test from 'node:test'
import assert from 'node:assert/strict'
import { clientConsultancies, farmConsultancies } from '../server/regions.ts'
import { normalize } from '../server/normalize.ts'

const now = Date.parse('2026-03-20T12:00Z')
const published = '2026-03-01'
test('Agronomy uses published dates and public application IDs, omitting staff, rosters and closed projects', () => {
  const record = {
    id: 24,
    title: 'Agronomist Consultant',
    absolute_url: 'https://oneacrefund.org/vacancies/?gh_jid=24',
    content: '&lt;p&gt;Plan a harvest.&lt;/p&gt;',
    location: { name: 'Kenya' },
    offices: [{ location: 'Kenya' }],
    first_published: published,
    application_deadline: '2026-04-04',
  }
  const jobs = farmConsultancies(
    {
      jobs: [
        null,
        record,
        { ...record, title: 'Farm Manager' },
        { ...record, title: 'Consultant roster' },
        { ...record, id: 23 },
        { ...record, application_deadline: '2026-03-19' },
        { ...record, first_published: '2025-01-01' },
      ],
    },
    now,
  )
  assert.equal(jobs.length, 1)
  const job = normalize(jobs[0])
  assert.equal(job?.contact, 'Form')
  assert.equal(job?.description, 'Plan a harvest.')
  assert.equal(job?.expiresAt, '2026-04-04T00:00:00.000Z')
  assert.deepEqual(job?.countries, ['Kenya'])
  assert.equal(job?.worldwide, false)
  assert.throws(() => farmConsultancies({ jobs: [] }, now))
})

test('Workable merges repeated client forms and ignores hidden locations, future roles and unusable URLs', () => {
  const record = {
    title: 'Consultant(e) en recherche',
    shortcode: '12345ABCDE',
    url: 'https://apply.workable.com/j/12345ABCDE',
    application_url: 'https://apply.workable.com/j/12345ABCDE/apply',
    published_on: published,
    telecommuting: true,
    description: 'Recherche en santé. Contact someone@example.org',
    locations: [
      { country: 'Madagascar', hidden: false },
      { country: 'Canada', hidden: true },
    ],
  }
  const body = {
    name: 'Research partner',
    jobs: [
      record,
      { ...record, locations: [{ country: 'Mauritius', hidden: false }] },
      { ...record, application_url: 'https://example.org/' },
      { ...record, title: 'Project coordinator' },
      { ...record, published_on: '2027-01-01' },
    ],
  }
  const jobs = clientConsultancies(body, now)
  assert.equal(jobs.length, 1)
  const job = normalize(jobs[0])
  assert.equal(job?.workplace, 'Remote')
  assert.equal(job?.worldwide, false)
  assert.deepEqual(job?.countries, ['Madagascar', 'Mauritius'])
  assert.doesNotMatch(JSON.stringify(jobs), /someone@example.org|Canada/)
  assert.equal(job?.contact, 'Form')
  assert.deepEqual(clientConsultancies({ ...body, jobs: body.jobs.slice(2) }, now), [])
  assert.throws(() => clientConsultancies({ jobs: [] }, now))
})
