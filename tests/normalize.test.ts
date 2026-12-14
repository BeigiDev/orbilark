import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalize } from '../server/normalize.ts'
import type { RawJob } from '../server/types.ts'

const raw: RawJob = {
  title: 'Senior Full Stack Engineer',
  company: 'US &amp; UK',
  url: 'https://work.example/jobs/5',
  externalId: '5',
  description: '',
}
function job(override: Partial<RawJob>) {
  const result = normalize({ ...raw, ...override })
  assert.ok(result)
  return result
}

test('Remote, worldwide and country restrictions remain separate', () => {
  for (const location of ['WFH', 'Home based - EMEA', 'Remote (EU)', '100% remote', 'Remote (UTC +4)']) {
    assert.equal(job({ location }).workplace, 'Remote')
    assert.equal(job({ location }).worldwide, false)
    assert.deepEqual(job({ location }).countries, [])
  }
  for (const location of [
    'Remote (Global)',
    'Home based - Worldwide',
    'WFE',
    'Anywhere in the world',
    'Work from anywhere',
  ]) {
    assert.equal(job({ location }).workplace, 'Remote')
    assert.equal(job({ location }).worldwide, true)
  }
  const location = 'Worldwide'
  assert.equal(job({ location, workplace: 'Hybrid' }).worldwide, false)
  assert.equal(job({ location, countries: ['GB'] }).worldwide, false)
  assert.equal(job({ location, title: 'Developer - US' }).worldwide, false)
  assert.equal(job({ location, title: 'Developer (APAC)' }).worldwide, false)
  assert.equal(
    job({ location, title: 'Developer, Observability - Logging (Japan, Singapore)' }).location,
    'Japan, Singapore',
  )
  assert.equal(job({ location: 'Anywhere in Germany' }).worldwide, false)
  assert.deepEqual(job({ location: 'Worldwide except Germany' }).countries, [])
})

test('Explicit codes, place names, country aliases and territory words are normalized without substring matches', () => {
  assert.deepEqual(
    job({
      countries: ['ca', 'POL', 'Canada'],
      location: 'Remote, Canada; Remote, Poland; Remote, United Kingdom',
    }).countries,
    ['Canada', 'Poland', 'United Kingdom'],
  )
  assert.deepEqual(job({ location: 'US only, UK and United Arab Emirates' }).countries, [
    'United States',
    'United Kingdom',
    'United Arab Emirates',
  ])
  assert.deepEqual(job({ location: 'San Francisco, CA, United States of America' }).countries, [
    'United States',
  ])
  assert.deepEqual(job({ location: 'Remote in Auckland, New Zealand' }).countries, ['New Zealand'])
  assert.deepEqual(job({ location: 'Amsterdam, Nederland' }).countries, ['Netherlands'])
  assert.deepEqual(job({ location: 'Atlanta, Georgia, USA' }).countries, ['United States'])
  assert.deepEqual(job({ location: 'Remote in EMEA, join us' }).countries, [])
  assert.deepEqual(job({ location: 'Remote (UK)' }).countries, ['United Kingdom'])
})

test('Explicit feed values take precedence and missing values stay unknown', () => {
  const result = job({
    title: 'Senior Product Designer (remote)',
    workplace: 'Hybrid',
    employment: 'PartTime',
    category: 'Product',
  })
  assert.equal(result.workplace, 'Hybrid')
  assert.equal(result.employment, 'Part-time')
  assert.equal(result.seniority, 'Senior')
  assert.equal(result.category, 'Design')
  assert.equal(job({ employment: 'full_time' }).employment, 'Full-time')
  assert.equal(job({ employment: 'Intern' }).seniority, 'Internship')
  assert.equal(job({ title: 'Support Representative', tags: ['Junior'] }).seniority, 'Junior')
  assert.equal(job({ title: 'QA Tester', workplace: 'onsite' }).workplace, 'On-site')
  const missing = job({ title: 'New role', description: 'Our company has a remote team in Japan.' })
  assert.equal(missing.workplace, 'Unspecified')
  assert.equal(missing.seniority, 'Unspecified')
  assert.equal(missing.category, 'Other')
  assert.equal(missing.employment, 'Unspecified')
  assert.deepEqual(missing.countries, [])
  assert.equal(missing.worldwide, false)
  assert.equal(missing.postedAt, '')
  assert.equal(missing.salary, '')
})

test('Categories derive from the specific role before broad department names', () => {
  for (const [title, category] of Object.entries({
    'Senior Data Analyst': 'Data & AI',
    'Lead Product Manager': 'Product',
    'Product Marketing Manager': 'Marketing',
    'Solutions Engineer': 'Engineering',
    'Head of Sales': 'Sales',
    'Payroll Analyst': 'Finance',
    'UX Researcher': 'Design',
    'Medical Assistant': 'Healthcare',
    'Customer Success Manager': 'Customer Success',
    'Senior Content Writer': 'Writing',
    'Security Engineer': 'Security',
    'Staff Engineer, Growth': 'Engineering',
  }))
    assert.equal(job({ title }).category, category, title)
})

test('Encoded HTML and source tags produce plain, bounded and deduplicated content', () => {
  const result = job({
    title: 'Senior React Engineer',
    tags: ['react', 'JS', 'NodeJS', 'SQL', 'sql', 'SQL'],
    description:
      '&lt;p&gt;C++, C#, React.js and .NET&lt;/p&gt;&lt;p&gt;Postgres, Oracle, NoSQL&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;',
  })
  assert.equal(result.company, 'US & UK')
  assert.equal(result.description, 'C++, C#, React.js and .NET\n\nPostgres, Oracle, NoSQL')
  assert.deepEqual(result.tags, ['React', 'JS', 'Node.js', 'SQL', 'C++', 'C#', '.NET', 'PostgreSQL'])
  assert.equal(job({ description: 'A\n\nB costs < $5' }).description, 'A\n\nB costs < $5')
  assert.equal(
    job({ description: '<div>&lt;p&gt;Research &amp;amp; Design&lt;/p&gt;</div>' }).description,
    'Research & Design',
  )
  assert.equal(job({ description: 'x'.repeat(100000) }).description.length, 60000)
})

test('Unusable identifiers, unsafe links, missing employers and missing titles are discarded', () => {
  for (const url of [
    '//site.test',
    'file:///etc',
    'javascript:alert(1)',
    'data:text/html,bad',
    'https://user:pass@work.test',
    'http://127.0.0.1/',
  ]) {
    assert.equal(normalize({ ...raw, url }), null)
  }
  for (const key of ['company', 'title', 'externalId'])
    assert.equal(normalize({ ...raw, [key]: ' ' }), null)
  assert.equal(job({ logo: 'javascript:abc' }).logo, '')
})

test('Dates are UTC, monetary periods are preserved, and malformed prices and timestamps are omitted', () => {
  const result = job({
    postedAt: '2026-03-05 11:30:00',
    expiresAt: '2026-03-07T01:00:00+02:00',
    salary: 'EUR 40–60/hour',
  })
  assert.equal(result.postedAt, '2026-03-05T11:30:00.000Z')
  assert.equal(result.expiresAt, '2026-03-06T23:00:00.000Z')
  assert.equal(result.salary, 'EUR 40–60/hour')
  assert.equal(job({ postedAt: 'bad' }).postedAt, '')
  assert.equal(job({ salary: 'Competitive' }).salary, '')
})

test('Conflicting eligibility text triggers review without losing global or remote labels', () => {
  for (const description of [
    'You must be authorized to work in the US.',
    'Must be a U.S. citizen.',
    'Working hours must overlap with PST.',
    '• Located in the US or Canada',
    'This role will be based remotely in the EMEA region.',
    'We can only consider candidates based in or around European time zones.',
    'This role is remote, based in the United States or Canada.',
  ]) {
    const result = job({ location: 'Worldwide', description })
    assert.equal(result.worldwide, true, description)
    assert.equal(result.reviewLocation, true, description)
    assert.equal(result.workplace, 'Remote')
    assert.match(result.location, /description/)
  }
  for (const description of [
    'HQ based in the US. We hire around the world.',
    'The salary range for candidates located in Canada is 80–95k CAD.',
    'We cover all time zones.',
    'Our team is located in Europe.',
  ])
    assert.equal(job({ location: 'Worldwide', description }).worldwide, true, description)
})

test('Hiring restrictions flag worldwide listings but local benefit descriptions do not', () => {
  for (const description of [
    'Location: Remote – LATAM Only',
    'US-Based Applicants Only | 100% Remote',
    'Location: Remote, EU based',
    'Candidates must reside in Singapore.',
  ]) {
    assert.equal(job({ location: 'Worldwide', description }).reviewLocation, true)
  }
  for (const description of [
    'Stock purchase plan (US only)',
    'Find us only on our official website',
    'US based applicants only $85,000–125,000',
  ]) {
    assert.equal(job({ location: 'Worldwide', description }).reviewLocation, undefined)
  }
})
