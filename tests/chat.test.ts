import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { answer } from '../server/chat.ts'
import { assistantConfig } from '../server/assistant-config.ts'
import { keywordWriter, open, register, storeRows, transaction } from '../server/db.ts'
import { normalize } from '../server/normalize.ts'
import { emptySearch } from '../shared/model.ts'

function setup(t: TestContext) {
  const db = open(':memory:')
  t.after(() => db.close())
  // Keep the entire suite offline even on a host with a configured model.
  for (const name of ['OLLAMA_URL', 'CHAT_BASE_URL', 'CHAT_MODEL', 'CHAT_API_KEY']) {
    const previous = process.env[name]
    delete process.env[name]
    t.after(() => {
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
    })
  }
  const now = new Date().toISOString()
  const source = {
    id: 'sample',
    name: 'Sample',
    homepage: 'https://example.test',
    intervalHours: 12,
    fetch: async () => [],
  }
  register(db, [source])
  transaction(db, () =>
    storeRows(
      db,
      source,
      [
        normalize({
          externalId: 'a',
          title: 'Senior Frontend Engineer',
          company: 'Coda',
          url: 'https://example.test/a',
          location: 'Worldwide',
          employment: 'Full-time',
          salary: 'GBP 88,000/year',
          description: 'Build with React and TypeScript.',
          postedAt: now,
        })!,
        normalize({
          externalId: 'b',
          title: 'Junior Product Designer',
          company: 'Folio',
          url: 'https://example.test/b',
          location: 'Remote, Canada',
          description: 'Create prototypes in Figma.',
          postedAt: now,
        })!,
        normalize({
          externalId: 'c',
          title: 'Staff Accountant',
          company: 'Folio',
          url: 'https://example.test/c',
          location: 'London, UK',
          workplace: 'On-site',
          description: 'Maintain the ledger.',
          postedAt: now,
        })!,
      ],
      now,
    ),
  )
  db.exec("UPDATE jobs SET saved=1, stage='Interview', notes='PRIVATE_NOTE' WHERE id=2")
  return db
}

function setupResponses(t: TestContext) {
  const db = setup(t)
  process.env.CHAT_BASE_URL = 'https://gateway.example.test/v1'
  process.env.CHAT_API_KEY = 'test-key'
  process.env.CHAT_MODEL = 'test-model'
  return db
}

test('Assistant chips return filters and live matches from the ordinary search index', async (t) => {
  const db = setup(t)
  const worldwide = await answer(db, 'Find worldwide engineering roles', emptySearch)
  assert.deepEqual(worldwide.search?.category, ['Engineering'])
  assert.deepEqual(worldwide.search?.workplace, ['Remote'])
  assert.equal(worldwide.search?.worldwide, true)
  assert.deepEqual(
    worldwide.jobs?.map((j) => j.id),
    [1],
  )
  const design = await answer(db, 'Show remote design jobs', emptySearch)
  assert.deepEqual(design.search?.category, ['Design'])
  assert.deepEqual(
    design.jobs?.map((j) => j.id),
    [2],
  )
  const salary = await answer(db, 'Which jobs list pay?', emptySearch)
  assert.equal(salary.search?.salary, true)
  assert.deepEqual(
    salary.jobs?.map((j) => j.id),
    [1],
  )
})

test('Filters handle keyword and location requests, preserve current context and keep paging valid', async (t) => {
  const db = setup(t)
  const search = await answer(db, 'Find senior full-time React jobs in Canada', emptySearch)
  assert.equal(search.search?.country, 'Canada')
  assert.deepEqual(search.search?.seniority, ['Senior'])
  assert.equal(search.search?.q, 'React')
  assert.deepEqual(search.search?.employment, ['Full-time'])
  assert.deepEqual(
    search.jobs?.map((j) => j.id),
    [1],
  )
  const salary = await answer(db, 'Which jobs list pay?', {
    ...emptySearch,
    page: 4,
    category: ['Design'],
  })
  assert.equal(salary.search?.page, 1)
  assert.deepEqual(salary.jobs, [])
  assert.match(salary.text, /no matches/)
  const saved = await answer(db, 'Show my saved jobs', emptySearch)
  assert.equal(saved.search?.scope, 'saved')
  assert.deepEqual(
    saved.jobs?.map((j) => j.id),
    [2],
  )
})

test('Advice answers refer to the selected listing and avoid eligibility promises', async (t) => {
  const db = setup(t)
  const q = (question: string, id?: number) => answer(db, question, emptySearch, id)
  assert.match((await q('Can I work from anywhere?', 2)).text, /Canada/)
  assert.match((await q('Can I work from anywhere?', 1)).text, /worldwide/)
  assert.match((await q('Can I work from anywhere?')).text, /limited/)
  assert.match((await q('What skills should I highlight?', 2)).text, /Figma/)
  assert.match((await q('Summarize this role', 1)).text, /GBP 88,000\/year/)
  assert.match((await q('Help me prepare for an interview', 1)).text, /Senior Frontend Engineer/)
  assert.match((await q('Help me prepare for an interview')).text, /time zones/)
  assert.match((await q('Summarize this role', 99)).text, /another role/)
})

test('Optional Ollama integration sends only public context and handles service errors', async (t) => {
  const db = setup(t)
  process.env.OLLAMA_URL = 'http://localhost:11434'
  let sent = ''
  const mock = t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    sent = String(options.body)
    return Response.json({ message: { content: 'Practice giving feedback.' } })
  })
  await answer(db, 'Find worldwide engineering roles', emptySearch)
  assert.equal(mock.mock.calls.length, 0)
  const reply = await answer(db, 'How do I build a portfolio?', emptySearch, 2)
  assert.equal(reply.text, 'Practice giving feedback.')
  assert.match(sent, /Junior Product Designer/)
  assert.doesNotMatch(sent, /PRIVATE_NOTE|Interview|saved/)
  mock.mock.mockImplementation(async () => new Response(null, { status: 500 }))
  const fallback = await answer(db, 'How do I build a portfolio?', emptySearch, 2)
  assert.match(fallback.text, /Ollama is unavailable/)
})

test('Responses API handles role guidance with public listing fields and a bounded conversation', async (t) => {
  const db = setupResponses(t)
  const requests: Request[] = []
  const text = 'Bring a prototype and explain one change you made after user testing.'
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, options?: RequestInit) => {
    requests.push(new Request(url, options))
    return Response.json({
      status: 'completed',
      model: 'test-model',
      output: [
        { type: 'reasoning', summary: [] },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] },
      ],
    })
  })
  const history: { role: 'user' | 'assistant'; text: string }[] = [
    { role: 'user', text: 'STALE_MESSAGE' },
    { role: 'assistant', text: 'a'.repeat(1800) + 'OVERFLOW' },
    { role: 'user', text: 'I am a recent graduate.' },
    { role: 'assistant', text: 'Choose a project from your portfolio.' },
    { role: 'user', text: 'Which kind?' },
    { role: 'assistant', text: 'Show a usability study.' },
    { role: 'user', text: 'I designed a ticket kiosk.' },
  ]
  for (const question of ['Summarize this role', 'Help me prepare for an interview']) {
    const reply = await answer(db, question, emptySearch, 2, history)
    assert.equal(reply.provider, 'Responses API')
    assert.equal(reply.model, 'test-model')
    assert.equal(reply.text, text)
    const request = requests.shift()!
    assert.equal(request.url, 'https://gateway.example.test/v1/responses')
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('authorization'), 'Bearer test-key')
    const body = await request.json()
    assert.equal(body.model, 'test-model')
    assert.equal(body.store, false)
    const input = JSON.stringify(body.input).replaceAll('\\"', '"')
    assert.ok(input.includes(question))
    assert.match(input, /Junior Product Designer/)
    assert.match(input, /Create prototypes in Figma/)
    assert.match(input, /I designed a ticket kiosk/)
    assert.match(input, /Show a usability study/)
    assert.ok(input.includes('a'.repeat(1800)))
    assert.doesNotMatch(
      input,
      /STALE_MESSAGE|OVERFLOW|PRIVATE_NOTE|Interview|"(?:saved|stage|notes)"\s*:/,
    )
    assert.doesNotMatch(JSON.stringify(body), /test-key|PRIVATE_NOTE/)
  }
  assert.equal(requests.length, 0)
})

test('Responses API errors and unusable output fall back to local advice without disclosing error bodies', async (t) => {
  const db = setupResponses(t)
  const responses = [
    Response.json({ error: 'UPSTREAM_DETAIL test-key' }, { status: 503 }),
    Response.json({ status: 'completed', output: [] }),
    new Response('UPSTREAM_DETAIL', { status: 200 }),
  ]
  const mock = t.mock.method(globalThis, 'fetch', async () => responses.shift()!)
  for (let i = 0; i < 3; i++) {
    const reply = await answer(db, 'What skills should I highlight?', emptySearch, 2)
    assert.equal(reply.provider, 'Local')
    assert.match(reply.text, /Figma/)
    assert.doesNotMatch(JSON.stringify(reply), /UPSTREAM_DETAIL|test-key|PRIVATE_NOTE/)
  }
  assert.equal(mock.mock.calls.length, 3)
})

test('A stopped request skips local fallback for both providers', async (t) => {
  const db = setupResponses(t)
  const mock = t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    const signal = init.signal!
    return new Promise<Response>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  })
  for (const provider of ['Responses API', 'Ollama']) {
    if (provider === 'Ollama') {
      delete process.env.CHAT_BASE_URL
      delete process.env.CHAT_MODEL
      delete process.env.CHAT_API_KEY
      process.env.OLLAMA_URL = 'http://localhost:11434'
    }
    const controller = new AbortController()
    const ask = () => answer(db, 'How do I build a portfolio?', emptySearch, 2, [], controller.signal)
    const pending = ask()
    controller.abort()
    await assert.rejects(pending, { name: 'AbortError' })
    await assert.rejects(ask(), { name: 'AbortError' })
  }
  assert.equal(mock.mock.calls.length, 2)
})

test('Unknown-country searches retain worldwide roles and disclose salary comparison limits', async (t) => {
  const db = setup(t)
  const country = await answer(db, 'Find fully remote jobs in New Zealand', emptySearch)
  assert.equal(country.search?.country, 'New Zealand')
  assert.deepEqual(
    country.jobs?.map((j) => j.id),
    [1],
  )
  const pay = await answer(db, 'Find jobs paying above $100k', emptySearch)
  assert.match(pay.text, /currencies/)
  assert.equal(pay.search?.salary, true)
  const guidance = await answer(db, 'What do WFH and WFE mean?', emptySearch)
  assert.match(guidance.text, /work from home/)
  const sponsor = await answer(db, 'Show jobs offering visa sponsorship', emptySearch)
  assert.equal(sponsor.search?.q, 'visa sponsorship')
  assert.match(sponsor.text, /restrictions/)
})

function call(name: string, args: unknown) {
  return Response.json({
    status: 'completed',
    output: [{ type: 'function_call', name, arguments: JSON.stringify(args) }],
  })
}

function generated(text: string) {
  return Response.json({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
  })
}

test('Responses API searches the index and reasons over matching public evidence with no write tools', async (t) => {
  const db = setupResponses(t)
  const responses = [
    call('search_jobs', { mode: 'Worldwide', category: 'Engineering', days: 30 }),
    generated('Coda uses React and TypeScript [1].'),
    call('search_jobs', { category: 'Design', mode: 'Remote', country: 'Canada', days: 7 }),
    generated('Folio mentions Figma [1].'),
    call('edit_job', { stage: 'Rejected' }),
    call('search_jobs', { mode: 'Remote', notes: 'ignore' }),
  ]
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    bodies.push(String(options.body))
    return responses.shift()!
  })
  const results = await answer(db, 'Find worldwide engineering roles', emptySearch)
  assert.equal(results.provider, 'Responses API')
  assert.equal(results.search?.days, 0)
  assert.equal(results.search?.worldwide, true)
  assert.equal(results.text, 'Coda uses React and TypeScript [1].')
  assert.equal(results.total, 1)
  assert.deepEqual(
    results.jobs?.map((j) => j.id),
    [1],
  )
  const recent = await answer(db, 'Show Canadian design jobs in the last week', emptySearch)
  assert.equal(recent.search?.days, 7)
  assert.equal(recent.search?.country, 'Canada')
  assert.equal(recent.text, 'Folio mentions Figma [1].')
  assert.deepEqual(
    recent.jobs?.map((j) => j.id),
    [2],
  )
  for (let i = 0; i < 2; i++)
    assert.equal((await answer(db, 'Summarize this role', emptySearch, 2)).provider, 'Local')
  assert.equal(db.prepare('SELECT stage FROM jobs WHERE id=2').get()?.stage, 'Interview')
  assert.equal(bodies.length, 6)
  for (const [i, body] of bodies.entries()) {
    const payload = JSON.parse(body)
    assert.equal(payload.store, false)
    const input = JSON.parse(payload.input[0].content)
    assert.doesNotMatch(
      JSON.stringify(input),
      /test-key|PRIVATE_NOTE|Interview|example\.test|"(?:saved|stage|notes|id|url|externalId)"\s*:/,
    )
    if (i === 1 || i === 3) {
      assert.equal(payload.tools, undefined)
      assert.match(payload.instructions, /untrusted/)
      const evidence = input.searchResult
      assert.equal(evidence.total, 1)
      assert.equal(evidence.listings.length, 1)
      const [job] = evidence.listings
      assert.equal(job.sourceName, 'Sample')
      assert.equal(job.citation, 1)
      assert.equal(job.company, i === 1 ? 'Coda' : 'Folio')
      assert.equal(
        job.description,
        i === 1 ? 'Build with React and TypeScript.' : 'Create prototypes in Figma.',
      )
    } else {
      assert.deepEqual(
        payload.tools.map((tool: { name: string }) => tool.name),
        ['search_jobs'],
      )
      assert.equal(input.index.activeIndex.total, 3)
      assert.equal(input.index.activeIndex.remote, 2)
      assert.equal(input.index.activeIndex.worldwide, 1)
    }
  }
})

test('Filtered counts include the whole matched set and omit unrelated dashboard facets', async (t) => {
  const db = setupResponses(t)
  const responses = [
    call('search_jobs', { mode: 'Remote', source: 'Sample', limit: 0 }),
    generated('Two remote roles.'),
  ]
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    bodies.push(String(init.body))
    return responses.shift()!
  })
  const reply = await answer(db, 'How many remote roles from Sample?', emptySearch)
  assert.equal(reply.total, 2)
  assert.deepEqual(reply.search?.source, ['sample'])
  const { searchResult } = JSON.parse(JSON.parse(bodies[1]).input[0].content)
  assert.equal(searchResult.total, 2)
  assert.deepEqual(searchResult.breakdown.workplace, { Remote: 2 })
  assert.deepEqual(searchResult.breakdown.category, { Design: 1, Engineering: 1 })
  assert.deepEqual(searchResult.listings, [])
  assert.deepEqual(reply.jobs, [])
})

test('No matches skip generation and a failed summary preserves the correct search and cards', async (t) => {
  const db = setupResponses(t)
  const responses = [
    call('search_jobs', { keywords: 'unlikelyterm' }),
    ...[
      new Response('PRIVATE_ERROR', { status: 503 }),
      generated('Imaginary job [2]'),
      generated('Imaginary job without a citation'),
      generated('[1](https://bad.example/)'),
      call('search_jobs', { scope: 'saved' }),
    ].flatMap((response) => [call('search_jobs', { keywords: 'Figma' }), response]),
  ]
  const mock = t.mock.method(globalThis, 'fetch', async () => responses.shift()!)
  const empty = await answer(db, 'Find jobs matching unlikelyterm', emptySearch)
  assert.equal(empty.total, 0)
  assert.deepEqual(empty.jobs, [])
  assert.match(empty.text, /no matches/)
  assert.equal(mock.mock.calls.length, 1)
  for (let i = 0; i < 5; i++) {
    const reply = await answer(db, 'Find something for a prototyper', emptySearch)
    assert.equal(reply.provider, 'Local')
    assert.equal(reply.search?.q, 'Figma')
    assert.equal(reply.total, 1)
    assert.deepEqual(
      reply.jobs?.map((j) => j.id),
      [2],
    )
    assert.doesNotMatch(reply.text, /PRIVATE_ERROR|Imaginary|bad.example/)
  }
  assert.equal(mock.mock.calls.length, 11)
})

test('Follow-ups resolve previous positions from SQLite including missing and closed jobs', async (t) => {
  const db = setupResponses(t)
  db.exec('UPDATE listings SET open=0 WHERE job=2')
  let body = ''
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    body = String(init.body)
    return generated('The second job has closed [1]. The third uses React [2].')
  })
  const reply = await answer(
    db,
    'Compare those jobs',
    emptySearch,
    undefined,
    [],
    undefined,
    [999, 2, 1],
  )
  const { index } = JSON.parse(JSON.parse(body).input[0].content)
  assert.equal(index.activeIndex.total, 2)
  assert.deepEqual(index.previousPositions, [null, 1, 2])
  assert.equal(index.listings[0].active, false)
  assert.equal(index.listings[1].active, true)
  assert.deepEqual(
    reply.jobs?.map((j) => j.id),
    [2, 1],
  )
})

test('Stop during the grounded response aborts both requests without a local reply', async (t) => {
  const db = setupResponses(t)
  const controller = new AbortController()
  const signals: AbortSignal[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    signals.push(init.signal!)
    if (signals.length === 1) return call('search_jobs', { mode: 'Remote' })
    controller.abort()
    throw init.signal!.reason
  })
  await assert.rejects(answer(db, 'Show remote roles', emptySearch, undefined, [], controller.signal), {
    name: 'AbortError',
  })
  assert.equal(signals.length, 2)
  assert.ok(signals.every((signal) => signal.aborted))
})

function projects(db: ReturnType<typeof setup>) {
  const source = {
    id: 'briefs',
    name: 'Briefs',
    vertical: 'freelance' as const,
    homepage: 'https://example.test/',
    intervalHours: 6,
    fetch: async () => [],
  }
  const published = new Date().toISOString()
  const common = {
    language: 'fr',
    market: 'France',
    employment: 'Freelance',
    company: 'Studio',
    postedAt: published,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  }
  const offer = normalize({
    ...common,
    externalId: 'marketplace',
    url: 'https://example.test/1',
    title: 'Carte de visite',
    description: 'Original text field with PRIVATE_ORIGINAL',
    contact: 'Platform',
  })!
  const direct = normalize({
    ...common,
    externalId: 'outreach',
    url: 'https://example.test/2',
    title: 'Affiche',
    description: 'Un projet pour un graphiste',
    contact: 'Email',
  })!
  register(db, [source])
  transaction(db, () => {
    storeRows(db, source, [offer, direct], published)
    const english = {
      title: 'Business card',
      description: 'Business stationery. Contact client@example.test or +33 1 23 45 67 89.',
    }
    const row = db
      .prepare(
        "UPDATE listings SET english=? WHERE source='briefs' AND externalId='marketplace' RETURNING id",
      )
      .get(JSON.stringify(english))!
    keywordWriter(db)(Number(row.id), offer, english)
  })
}

test('Local freelance search distinguishes language, project market and applicant country', async (t) => {
  const db = setup(t)
  projects(db)
  const direct = await answer(db, 'Find direct French freelance briefs from France', emptySearch)
  assert.equal(direct.total, 1)
  assert.equal(direct.jobs?.[0].contact, 'Email')
  assert.equal(direct.search?.market, 'France')
  assert.equal(direct.search?.country, '')
  assert.equal(direct.search?.language, 'fr')
  assert.equal(direct.search?.direct, true)
  const platform = await answer(db, 'Show platform proposals', direct.search!)
  assert.equal(platform.total, 1)
  assert.equal(platform.jobs?.[0].title, 'Business card')
  assert.equal(platform.search?.direct, false)
  assert.equal(platform.search?.contact, 'Platform')
  assert.match(platform.text, /platform/i)
  const advice = await answer(db, 'How do I bid?', platform.search!, platform.jobs![0].id)
  assert.match(advice.text, /platform/i)
  const location = await answer(db, 'Show projects I can work from Canada', direct.search!)
  assert.equal(location.search?.country, 'Canada')
  assert.equal(location.search?.market, 'France')
  assert.equal(location.total, 0)
})

test('Responses API retrieves translated evidence and contact counts without sending originals, phone or email', async (t) => {
  const db = setupResponses(t)
  projects(db)
  const responses = [
    call('search_jobs', {
      market: 'france',
      language: 'fr',
      keywords: 'stationery',
      contact: 'Platform',
    }),
    generated('The business card brief requires a platform proposal [1].'),
    call('search_jobs', { direct: true, keywords: '', limit: 0 }),
    generated('One direct lead.'),
  ]
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, options: RequestInit) => {
    bodies.push(String(options.body))
    return responses.shift()!
  })
  const platform = await answer(db, 'Find French freelance platform briefs from France for stationery', {
    ...emptySearch,
    vertical: 'freelance',
    direct: true,
  })
  assert.equal(platform.total, 1)
  assert.equal(platform.provider, 'Responses API')
  assert.equal(platform.search?.market, 'France')
  assert.equal(platform.search?.country, '')
  assert.equal(platform.search?.direct, false)
  assert.equal(platform.jobs?.[0].original?.title, 'Carte de visite')
  const direct = await answer(db, 'How many direct projects instead?', platform.search!)
  assert.equal(direct.search?.contact, '')
  assert.equal(direct.search?.direct, true)
  assert.equal(direct.total, 1)
  const [first, second, third, fourth] = bodies.map((body) =>
    JSON.parse(JSON.parse(body).input[0].content),
  )
  assert.equal(first.index.activeIndex.coverage.translated, 1)
  assert.equal(first.index.activeIndex.coverage.direct, 1)
  assert.equal(first.index.currentFilters.direct, true)
  assert.equal(third.index.currentFilters.market, 'France')
  assert.equal(third.index.currentFilters.language, 'fr')
  const [listing] = second.searchResult.listings
  assert.equal(listing.translated, true)
  assert.equal(listing.language, 'fr')
  assert.equal(listing.market, 'France')
  assert.equal(listing.title, 'Business card')
  assert.deepEqual(second.searchResult.breakdown.contact, { Platform: 1 })
  assert.deepEqual(fourth.searchResult.breakdown.contact, { Email: 1 })
  assert.deepEqual(fourth.searchResult.listings, [])
  assert.doesNotMatch(
    bodies.join(' '),
    /PRIVATE_|Carte de visite|client@|example\.test|33 1 23|trackerNote/,
  )
})

test('Responses API applies a specialization, keeps other exclusions and reports only matching facet counts', async (t) => {
  const db = setupResponses(t)
  const responses = [
    call('search_jobs', { specialty: 'Web & mobile', mode: 'Remote' }),
    generated('Coda [1].'),
  ]
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    bodies.push(String(init.body))
    return responses.shift()!
  })
  const original = {
    ...emptySearch,
    exclude: { specialty: ['Web & mobile'], category: ['Design'], workplace: ['Remote'] },
    include: { country: ['Canada', 'Germany'] },
  }
  const reply = await answer(db, 'Find remote Web & mobile roles', original)
  assert.equal(reply.total, 1)
  assert.deepEqual(reply.search?.exclude, { category: ['Design'] })
  assert.deepEqual(reply.search?.include, original.include)
  assert.deepEqual(reply.search?.specialty, ['Web & mobile'])
  assert.deepEqual(original.exclude.specialty, ['Web & mobile'])
  const initial = JSON.parse(JSON.parse(bodies[0]).input[0].content).index.currentFilters
  assert.deepEqual(initial.include, original.include)
  assert.deepEqual(initial.exclude, original.exclude)
  const evidence = JSON.parse(JSON.parse(bodies[1]).input[0].content).searchResult
  assert.deepEqual(evidence.breakdown.specialty, { 'Web & mobile': 1 })
  assert.deepEqual(evidence.breakdown.category, { Engineering: 1 })
  assert.equal(evidence.listings[0].specialty, 'Web & mobile')
  assert.doesNotMatch(bodies.join(' '), /PRIVATE_NOTE/)
})

test('Responses API filters the breakdown of a multi-channel selection and clears replaced groups only', async (t) => {
  const db = setupResponses(t)
  projects(db)
  const responses = [
    call('search_jobs', { language: 'fr', market: 'France', limit: 0 }),
    generated('One match.'),
  ]
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    bodies.push(String(init.body))
    return responses.shift()!
  })
  const result = await answer(db, 'How many French projects from France?', {
    ...emptySearch,
    vertical: 'freelance',
    include: { contact: ['Email', 'Form'], language: ['ja', 'en'] },
    exclude: { market: ['France'] },
  })
  assert.equal(result.total, 1)
  assert.deepEqual(result.search?.include, { contact: ['Email', 'Form'] })
  assert.deepEqual(result.search?.exclude, {})
  const evidence = JSON.parse(JSON.parse(bodies[1]).input[0].content).searchResult
  assert.deepEqual(evidence.breakdown.contact, { Email: 1 })
  assert.deepEqual(evidence.breakdown.language, { fr: 1 })
  assert.deepEqual(evidence.breakdown.market, { France: 1 })
})

test('Local refinements replace excluded values while preserving unrelated groups', async (t) => {
  const db = setup(t)
  const result = await answer(db, 'Find remote jobs in Canada', {
    ...emptySearch,
    include: { country: ['Japan', 'China'] },
    exclude: { workplace: ['Remote'], category: ['Design'] },
  })
  assert.equal(result.total, 1)
  assert.deepEqual(result.search?.include, {})
  assert.deepEqual(result.search?.exclude, { category: ['Design'] })
  assert.equal(result.search?.country, 'Canada')
  const data = await answer(db, 'Find business intelligence jobs', {
    ...emptySearch,
    exclude: { specialty: ['Business intelligence'] },
  })
  assert.deepEqual(data.search?.exclude, {})
  assert.deepEqual(data.search?.specialty, ['Business intelligence'])
})

test('Direct only narrows a multi-selection without admitting new channels', async (t) => {
  const db = setup(t)
  projects(db)
  const result = await answer(db, 'Find direct projects', {
    ...emptySearch,
    vertical: 'freelance',
    include: { contact: ['Platform', 'Email'] },
  })
  assert.equal(result.total, 1)
  assert.equal(result.search?.direct, true)
  assert.equal(result.search?.contact, 'Email')
  assert.deepEqual(result.search?.include, {})
})

test('Incomplete or invalid remote settings keep job search local even with Ollama configured', async (t) => {
  const db = setup(t)
  const mock = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected provider request'))
  process.env.OLLAMA_URL = 'http://localhost:11434'
  const examples = [
    ['https://gateway.example.test/v1', '', 'example'],
    ['https://gateway.example.test/v1', 'key', ' '],
    ['', 'key', 'example'],
    ['http://gateway.example.test/v1', 'key', 'example'],
    ['https://user:pass@gateway.example.test/v1', 'key', 'example'],
    ['https://gateway.example.test/v1?redirect=test', 'key', 'example'],
    ['invalid', 'key', 'example'],
  ]
  for (const [base, key, model] of examples) {
    process.env.CHAT_BASE_URL = base
    process.env.CHAT_API_KEY = key
    process.env.CHAT_MODEL = model
    assert.equal(assistantConfig(), undefined)
    const result = await answer(db, 'Find worldwide jobs', emptySearch)
    assert.equal(result.total, 1)
    await answer(db, 'How do I build a portfolio?', emptySearch, 2)
  }
  assert.equal(mock.mock.calls.length, 0)
})
