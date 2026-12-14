import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publicListing } from '../server/evidence.ts'
import { normalize } from '../server/normalize.ts'
import type { Job } from '../shared/model.ts'

function listing(description: string): Job {
  const posting = normalize({
    externalId: 'private-id',
    url: 'https://example.test/role',
    title: 'Senior Python Engineer',
    company: 'Sample',
    location: 'Remote, Canada',
    description,
    postedAt: '2026-03-04',
  })!
  return {
    ...posting,
    vertical: 'jobs',
    id: 21,
    active: false,
    source: 'private-source',
    sourceName: 'Sample Jobs',
    firstSeen: 'private-date',
    lastSeen: 'private-date',
    updated: 'private-date',
    notes: 'private-note',
    saved: true,
    stage: 'Interview',
  }
}

test('Only public posting fields cross the provider boundary', () => {
  const data = publicListing(listing('Apply at https://example.test/?ref=tracking'), 'Summarize')
  assert.equal(data.description, 'Apply at [link]')
  assert.equal(data.active, false)
  assert.equal(data.sourceName, 'Sample Jobs')
  assert.equal(data.postedAt, '2026-03-04T00:00:00.000Z')
  assert.deepEqual(data.countries, ['Canada'])
  assert.deepEqual(data.tags, ['Python'])
  assert.doesNotMatch(
    JSON.stringify(data),
    /private-|example\.test|tracking|Interview|"(?:id|saved|stage|notes|logo|url)"/,
  )
})

test('Short excerpts preserve late restrictions, amounts and skills in source order', () => {
  const filler = 'Learn about our company. '.repeat(350)
  const job = listing(
    [
      filler,
      'Annual compensation is USD 92,000.',
      filler,
      'We cannot sponsor visas.',
      filler,
      'You must be based in Toronto.',
      filler,
      'Three years of PyTorch experience required.',
      filler,
    ].join(' '),
  )
  const evidence = (question: string) => publicListing(job, question, 1400).description
  const answer = evidence('What is the pay and is work authorization provided?')
  assert.ok(answer.length <= 1400)
  assert.match(answer, /Annual compensation is USD 92,000\..*….*We cannot sponsor visas\./s)
  assert.match(evidence('Are there any location limits?'), /must be based in Toronto/)
  assert.match(evidence('What skills do I need?'), /Three years of PyTorch experience required/)
})

test('Long country lists indicate omissions and retain a requested country', () => {
  const job = listing('')
  job.countries = [...Array.from({ length: 40 }, (_, i) => 'Country ' + i), 'Spain']
  const result = publicListing(job, 'Can I work from Spain?')
  assert.ok(result.countriesTruncated)
  assert.equal(result.countries.length, 32)
  assert.ok(result.countries.includes('Spain'))
  assert.equal(job.countries[31], 'Country 31')
})

test('A repeated query term cannot overwhelm a single exact skill match and input budgets hold', () => {
  const job = listing('About the team. '.repeat(2500) + 'Rust and C++ ' + 'are optional. '.repeat(800))
  job.location = 'x'.repeat(10_000)
  job.tags = Array(80).fill('x'.repeat(1000))
  const result = publicListing(job, 'Does the team use Rust and C++?', 480)
  assert.match(result.description, /Rust and C\+\+/)
  assert.ok(result.description.length <= 480)
  assert.equal(result.location.length, 500)
  assert.equal(result.tags.length, 24)
  assert.equal(result.tags[0].length, 48)
  assert.ok(publicListing(job, '', 50_000).description.length <= 5000)
  assert.equal(publicListing(job, '', 0).description, '')
})
