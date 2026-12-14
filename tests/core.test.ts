import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open } from '../server/db.ts'
import { employer } from '../server/employers.ts'
import { freelanceBoards } from '../server/freelance-boards.ts'
import { sync } from '../server/ingest.ts'
import { search, status } from '../server/search.ts'
import { emptySearch } from '../shared/model.ts'

test('Offline catalog from public feeds to searchable jobs and client projects', async (t) => {
  // Keep the check independent of both a developer's environment and wall-clock date.
  for (const key of ['CHAT_BASE_URL', 'CHAT_API_KEY', 'CHAT_MODEL', 'OLLAMA_URL', 'OLLAMA_MODEL']) {
    const original = process.env[key]
    delete process.env[key]
    if (original !== undefined)
      t.after(() => {
        process.env[key] = original
      })
  }
  const db = open(':memory:')
  t.after(() => db.close())

  const posted = new Date(Date.now() - 3_600_000).toISOString()
  const url = 'https://company.example.test/careers/analytics'
  const title = 'Senior Data Analyst'
  const description = '<p>Build SQL dashboards for observatories.</p>'
  const fixtures = new Map([
    [
      'https://api.ashbyhq.com/posting-api/job-board/sample?includeCompensation=true',
      JSON.stringify({
        jobs: [
          {
            jobUrl: url,
            title,
            isListed: true,
            descriptionHtml: description,
            workplaceType: 'Remote',
            location: 'Worldwide',
            publishedAt: posted,
          },
          { jobUrl: url + '-draft', title: 'Unpublished role', isListed: false },
        ],
      }),
    ],
    [
      'https://boards-api.greenhouse.io/v1/boards/sample/jobs?content=true',
      JSON.stringify({
        jobs: [
          {
            id: 7,
            internal_job_id: 1,
            title,
            absolute_url: url + '?utm_source=board',
            content: description,
            first_published: posted,
            location: { name: 'Remote - Worldwide' },
          },
        ],
      }),
    ],
    [
      'https://jobs.wordpress.net/',
      `<a href="https://jobs.wordpress.net/job/brief/" class="job-card">
       <h2 class="job-card__title">Museum website</h2><span>Project</span><span>Remote</span></a>`,
    ],
    [
      'https://jobs.wordpress.net/job/brief/',
      `<time class="entry-date published" datetime="${posted}"></time>
      <div class="job-detail__body">Publish a searchable exhibition calendar.</div>
      <aside class="job-sidebar">
        <span class="job-sidebar__detail-label">Company</span><span class="job-sidebar__detail-value">Museum</span>
        <span class="job-sidebar__detail-label">Job Type</span><span class="job-sidebar__detail-value">Project</span>
        <span class="job-sidebar__detail-label">Budget</span><span class="job-sidebar__detail-value">USD 850</span>
        <div class="job-sidebar__apply"><a href="mailto:pitch@example.test">Apply via Email</a></div>
      </aside>`,
    ],
  ])
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    requests.push(input)
    const body = fixtures.get(input)
    assert.ok(body, 'Unexpected request during offline verification')
    return new Response(body)
  })
  const board = freelanceBoards.find((s) => s.id === 'wordpress-projects')
  assert.ok(board)
  const sources = [
    employer('ashby', 'sample', 'Sample'),
    employer('greenhouse', 'sample', 'Sample'),
    board,
  ]
  assert.deepEqual(await sync(db, sources), { succeeded: 3, failed: 0 })
  assert.deepEqual(requests.sort(), [...fixtures.keys()].sort())
  const catalog = status(db, false)
  assert.equal(catalog.ai, false)
  assert.equal(
    catalog.sources.reduce((n, s) => n + s.count, 0),
    2,
  )
  assert.equal(catalog.total, 1)

  // Search a description-only token, then constrain its inferred taxonomy.
  const roles = search(db, {
    ...emptySearch,
    q: 'observatories',
    worldwide: true,
    category: ['Data & AI'],
    specialty: ['Data analysis'],
  })
  assert.equal(roles.total, 1)
  assert.equal(roles.jobs[0].title, title)
  assert.equal(roles.jobs[0].workplace, 'Remote')
  assert.equal(roles.jobs[0].seniority, 'Senior')
  assert.ok(roles.jobs[0].tags.includes('SQL'))
  assert.doesNotMatch(roles.jobs[0].description, /<p>/)

  const projects = search(db, {
    ...emptySearch,
    vertical: 'freelance',
    q: 'exhibition',
    direct: true,
    contact: 'Email',
    salary: true,
  })
  assert.equal(projects.total, 1)
  assert.equal(projects.jobs[0].url, 'https://jobs.wordpress.net/job/brief/')
  assert.equal(projects.jobs[0].salary, 'USD 850')
  assert.equal(projects.jobs[0].contact, 'Email')
  assert.doesNotMatch(JSON.stringify(projects.jobs), /pitch@example/)
  assert.equal(search(db, { ...emptySearch, q: 'exhibition' }).total, 0)
})
