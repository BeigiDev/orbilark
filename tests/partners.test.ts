import test from 'node:test'
import assert from 'node:assert/strict'
import { partners } from '../server/partners.ts'
import { normalize } from '../server/normalize.ts'

const widget = partners.find((s) => s.id === 'workable-learnlight')!
const career = partners.find((s) => s.id === 'recruitee-mailerlite')!

test('Workable locations sharing one shortcode retain eligible countries and a single link', async (t) => {
  const posting = {
    shortcode: 'xyz',
    title: 'Language Tutor',
    url: 'https://example.test/tutor',
    telecommuting: true,
    employment_type: 'Part-time',
    published_on: '2026-03-04',
    description: '<p>Teach English</p>',
  }
  const brazil = { country: 'Brazil', countryCode: 'BR', city: 'Recife' }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      name: 'Learnlight',
      jobs: [
        {
          ...posting,
          locations: [
            brazil,
            { city: 'Hidden City', country: 'France', countryCode: 'FR', hidden: true },
          ],
        },
        { ...posting, locations: [brazil, { country: 'Japan', countryCode: 'JP', city: 'Osaka' }] },
        {
          ...posting,
          shortcode: 'xyz2',
          url: 'https://example.test/another',
          title: 'Hybrid tutor',
          country: 'Spain',
        },
      ],
    }),
  )
  const rows = (await widget.fetch()).map(normalize)
  assert.equal(rows.length, 2)
  const first = rows[0]!
  assert.equal(first.externalId, 'xyz')
  assert.equal(first.description, 'Teach English')
  assert.equal(first.url, posting.url)
  assert.equal(first.location, 'Recife, Brazil; Osaka, Japan')
  assert.deepEqual(first.countries, ['Brazil', 'Japan'])
  assert.equal(first.workplace, 'Remote')
  assert.equal(first.worldwide, false)
  assert.equal(first.postedAt, '2026-03-04T00:00:00.000Z')
  assert.equal(rows[1]?.workplace, 'Hybrid')
  assert.deepEqual(rows[1]?.countries, ['Spain'])
})

test('Recruitee drops unpublished ads and preserves location notes, compensation and deadlines', async (t) => {
  const job = {
    id: 123,
    title: 'Designer',
    status: 'published',
    remote: true,
    careers_url: 'https://example.test/design',
    published_at: '2026-03-09 12:45:00 UTC',
    close_at: '2026-04-04 18:20:17 UTC',
    employment_type_code: 'fulltime_permanent',
    locations: [
      { city: 'Porto', country: 'Portugal', country_code: 'PT', note: 'Must overlap with CET' },
    ],
    salary: { min: '2000', max: 3000, period: 'month', currency: 'EUR' },
    requirements: '<p>Figma</p>',
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      offers: [
        job,
        { ...job, id: 124, hybrid: true, salary: { min: null, max: null } },
        { ...job, id: 125, status: 'draft' },
      ],
    }),
  )
  const rows = (await career.fetch()).map(normalize)
  assert.equal(rows.length, 2)
  const first = rows[0]!
  assert.equal(first.workplace, 'Remote')
  assert.equal(first.worldwide, false)
  assert.deepEqual(first.countries, ['Portugal'])
  assert.match(first.location, /overlap with CET/)
  assert.equal(first.postedAt, '2026-03-09T12:45:00.000Z')
  assert.equal(first.expiresAt, '2026-04-04T18:20:17.000Z')
  assert.equal(first.salary, 'EUR 2000–3000 month')
  assert.equal(first.employment, 'Full-time')
  assert.equal(first.description, 'Figma')
  assert.equal(rows[1]?.workplace, 'Hybrid')
  assert.equal(rows[1]?.salary, '')
})

test('Malformed public board data fails before updating the index', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      name: 'Example',
      jobs: [{ shortcode: 'partial' }],
      offers: [{ title: 'Incomplete' }],
    }),
  )
  await assert.rejects(widget.fetch)
  await assert.rejects(career.fetch)
})
