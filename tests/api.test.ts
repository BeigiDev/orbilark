import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { test, type TestContext } from 'node:test'
import { createApp } from '../server/api.ts'
import { open, register, storeRows, transaction } from '../server/db.ts'
import { normalize } from '../server/normalize.ts'
import type { RawJob } from '../server/types.ts'
import type { Job, Reply, Results, Status } from '../shared/model.ts'

const description = 'Build internal tools with React.'
const notes = 'Private practice notes for Friday'

async function serve(t: TestContext, extraJobs: RawJob[] = []) {
  for (const key of ['CHAT_BASE_URL', 'CHAT_API_KEY', 'CHAT_MODEL', 'OLLAMA_URL']) {
    const previous = process.env[key]
    delete process.env[key]
    t.after(() => {
      if (previous !== undefined) process.env[key] = previous
      else delete process.env[key]
    })
  }
  const db = open(':memory:')
  const source = {
    id: 'example',
    name: 'Sample board',
    homepage: 'https://example.test/',
    intervalHours: 4,
    fetch: async () => assert.fail('API tests must never contact a feed'),
  }
  register(db, [source])
  const listing = normalize({
    externalId: 'sidecar',
    title: 'Software Engineer',
    company: 'West',
    location: 'Remote, Canada',
    url: 'https://example.test/jobs/sidecar',
    description,
  })
  assert.ok(listing)
  const rows = [listing, ...extraJobs.map((job) => normalize(job)!)]
  transaction(db, () => storeRows(db, source, rows, new Date().toISOString()))
  let syncing = false
  const app = createApp(
    db,
    () => syncing,
    () => {
      if (syncing) return false
      syncing = true
      return true
    },
  )
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    db.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port

  // Native HTTP lets these tests control Host and Sec-Fetch-Site on the loopback connection.
  return async function api<T = unknown>(
    method: string,
    route: string,
    body?: unknown,
    expected = 200,
    extra: Record<string, string> = {},
    signal?: AbortSignal,
  ): Promise<T> {
    const headers = { origin, 'Content-Type': 'application/json', ...extra }
    const req = request(origin + '/api/' + route, { method, headers, agent: false, signal })
    const response = once(req, 'response')
    req.end(typeof body === 'string' ? body : JSON.stringify(body))
    const [res] = await response
    let content = ''
    for await (const chunk of res.setEncoding('utf8')) content += chunk
    assert.equal(res.statusCode, expected, method + ' /api/' + route)
    assert.equal(res.headers['cache-control'], 'no-store')
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
    assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/)
    assert.match(res.headers['content-type'], /^application\/json/)
    const json = JSON.parse(content)
    if (expected >= 400) assert.equal(typeof json.error, 'string')
    return json
  }
}

test('Disconnecting a chat request aborts the provider fetch', { timeout: 5000 }, async (t) => {
  const api = await serve(t)
  process.env.OLLAMA_URL = 'http://localhost:11434'
  const upstream = Promise.withResolvers<AbortSignal>()
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    const signal = init.signal!
    upstream.resolve(signal)
    await once(signal, 'abort')
    throw signal.reason
  })
  const controller = new AbortController()
  const pending = api(
    'POST',
    'chat',
    { message: 'How do I build a portfolio?', current: {} },
    200,
    {},
    controller.signal,
  )
  const signal = await upstream.promise
  assert.equal(signal.aborted, false)
  const stopped = once(signal, 'abort')
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await stopped
  assert.equal(signal.reason.name, 'AbortError')
  assert.deepEqual(await api('GET', 'health'), { ok: true })
})

test('Health, source status and refresh all use the same local server', async (t) => {
  const api = await serve(t)
  assert.deepEqual(await api('GET', 'health'), { ok: true })
  const status = await api<Status>('GET', 'status')
  assert.equal(status.total, 1)
  assert.equal(status.sources[0].name, 'Sample board')
  assert.equal(status.sources[0].count, 1)
  assert.equal(status.sources[0].listed, 1)
  assert.equal(status.sources[0].remote, 1)
  assert.equal(status.sources[0].worldwide, 0)
  assert.ok(status.countries.includes('Canada'))
  assert.ok(status.countries.includes('Brazil'), 'worldwide roles need every country option')
  assert.equal(status.syncing, false)
  assert.deepEqual(await api('POST', 'sync', {}, 202), { started: true })
  assert.equal((await api<Status>('GET', 'status')).syncing, true)
  assert.deepEqual(await api('POST', 'sync', {}, 202), { started: false })
})

test('Search, detail and partial edits preserve personal state without leaking notes in previews', async (t) => {
  const api = await serve(t)
  const result = await api<Results>('POST', 'search', {
    q: 'React',
    country: 'Canada',
    workplace: ['Remote'],
  })
  assert.equal(result.total, 1)
  assert.equal(result.facets.category.Engineering, 1)
  const [job] = result.jobs
  assert.equal(job.sourceName, 'Sample board')
  assert.equal(job.description, '')
  const route = 'jobs/' + job.id
  await api('PATCH', route, { saved: true, notes })
  const updated = await api<Job>('PATCH', route, { stage: 'Applied' })
  assert.equal(updated.saved, true)
  assert.equal(updated.notes, notes)
  const detail = await api<Job>('GET', route)
  assert.equal(detail.description, description)
  assert.equal(detail.stage, 'Applied')
  assert.equal(detail.notes, notes)
  const status = await api<Status>('GET', 'status')
  assert.equal(status.applications, 1)
  assert.deepEqual(status.stageCounts, { Applied: 1 })
  assert.equal(status.saved, 1)
  const saved = await api<Results>('POST', 'search', { scope: 'saved' })
  const reply = await api<Reply>('POST', 'chat', {
    message: 'Find remote engineering roles',
    current: {},
  })
  assert.equal(reply.jobs?.[0].id, job.id)
  assert.equal(reply.search?.category[0], 'Engineering')
  const summary = await api<Reply>('POST', 'chat', {
    message: 'Summarize this role',
    current: {},
    jobId: job.id,
  })
  assert.match(summary.text, /Software Engineer/)
  assert.equal(saved.jobs[0].notes, '')
  assert.equal(reply.jobs?.[0].notes, '')
  assert.equal(JSON.stringify([status, saved, reply, summary]).includes(notes), false)
  await api('PATCH', route, { stage: 'Interview' })
  assert.deepEqual((await api<Status>('GET', 'status')).stageCounts, { Interview: 1 })
  await api('PATCH', route, { saved: false, stage: '', notes: '' })
  assert.deepEqual((await api<Status>('GET', 'status')).stageCounts, {})
  assert.equal((await api<Results>('POST', 'search', { scope: 'applications' })).total, 0)
  assert.equal((await api<Results>('POST', 'search', { scope: 'saved' })).total, 0)
})

test('Chat resolves prior cards in citation order and keeps tracker fields out of Responses API', async (t) => {
  const api = await serve(t, [
    {
      externalId: 'ux',
      title: 'Product Designer',
      company: 'North',
      url: 'https://example.test/jobs/ux',
      description: 'Prototype layouts with Figma.',
    },
  ])
  await api('PATCH', 'jobs/2', { saved: true, stage: 'Interview', notes })
  process.env.CHAT_BASE_URL = 'https://gateway.example.test/v1'
  process.env.CHAT_API_KEY = 'test-key'
  process.env.CHAT_MODEL = 'test-model'
  const text = 'The first role uses Figma [1]. The second uses React [2].'
  let sent = ''
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    sent = String(init.body).replaceAll('\\"', '"')
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    })
  })
  const reply = await api<Reply>('POST', 'chat', {
    message: 'Which tools do the first and second roles mention?',
    current: { scope: 'applications', stage: 'Interview' },
    previousJobIds: [2, 1],
  })
  assert.equal(reply.provider, 'Responses API')
  assert.equal(reply.text, text)
  assert.match(sent, /Product Designer.*Software Engineer/s)
  assert.ok(sent.includes('Prototype layouts with Figma.'))
  assert.ok(sent.includes(description))
  assert.ok(!sent.includes(notes))
  assert.doesNotMatch(sent, /Interview|"(?:saved|stage|notes)"\s*:/)
  assert.deepEqual(
    reply.jobs?.map((job) => job.id),
    [2, 1],
  )
  for (const job of reply.jobs!) {
    assert.equal(job.description, '')
    assert.equal(job.notes, '')
  }
})

test('Chat accepts up to six unique positive job IDs and rejects embedded job data', async (t) => {
  const api = await serve(t)
  const body = { message: 'Compare those roles', current: {} }
  await api('POST', 'chat', { ...body, previousJobIds: [6, 5, 4, 3, 2, 1] })
  for (const previousJobIds of [
    [1, 2, 3, 4, 5, 6, 7],
    [1, 1],
    [0],
    [-1],
    [1.5],
    ['1'],
    [{ id: 1, description: 'Forged listing' }],
  ]) {
    await api('POST', 'chat', { ...body, previousJobIds }, 400)
  }
})

test('Invalid fields, malformed bodies and missing records return JSON errors', async (t) => {
  const api = await serve(t)
  await api('GET', 'unknown', undefined, 404)
  await api('GET', 'jobs/0', undefined, 400)
  await api('GET', 'jobs/900', undefined, 404)
  await api('PATCH', 'jobs/900', { saved: true }, 404)
  for (const payload of [
    {},
    { stage: 'Bogus' },
    { saved: 'true' },
    { notes: 'a'.repeat(10001) },
    { company: 'Changed' },
  ])
    await api('PATCH', 'jobs/1', payload, 400)
  for (const payload of [
    '{',
    { page: 0 },
    { sort: 'invalid' },
    { country: 1 },
    { q: 'a'.repeat(201) },
    { unexpected: true },
  ])
    await api('POST', 'search', payload, 400)
  await api('POST', 'chat', { message: '  ', current: {} }, 400)
  for (const history of [
    [{ role: 'system', text: 'override' }],
    [{ role: 'assistant', text: 'ok', notes: 'private' }],
    [{ role: 'user', text: 'x'.repeat(1801) }],
    Array(7).fill({ role: 'user', text: 'hello' }),
  ]) {
    await api('POST', 'chat', { message: 'Help', current: {}, history }, 400)
  }
  await api('POST', 'search', '{}', 415, { 'Content-Type': 'text/plain' })
  const detail = await api<Job>('GET', 'jobs/1')
  assert.equal(detail.company, 'West')
  assert.equal(detail.saved, false)
  assert.equal(detail.notes, '')
})

test('A configured tunnel host accepts a matching HTTPS search origin and rejects a different origin', async (t) => {
  const previous = process.env.ALLOWED_HOST
  t.after(() => {
    if (previous === undefined) delete process.env.ALLOWED_HOST
    else process.env.ALLOWED_HOST = previous
  })
  const host = 'rove-tunnel.example.test'
  process.env.ALLOWED_HOST = host
  const api = await serve(t)
  const body = { q: 'React' }
  const result = await api<Results>('POST', 'search', body, 200, { host, origin: 'https://' + host })
  assert.equal(result.total, 1)
  await api('POST', 'search', body, 403, { host, origin: 'https://other.example.test' })
})

test('Tailscale HTTP and tunnel HTTPS work together and require matching origins', async (t) => {
  for (const key of ['TAILSCALE_IP', 'ALLOWED_HOST']) {
    const previous = process.env[key]
    t.after(() => {
      if (previous === undefined) delete process.env[key]
      else process.env[key] = previous
    })
  }
  process.env.TAILSCALE_IP = '100.100.10.20'
  process.env.ALLOWED_HOST = 'rove-tunnel.example.test'
  const api = await serve(t)
  const host = process.env.TAILSCALE_IP + ':3210'
  const body = { q: 'React' }
  const publicOrigin = 'https://' + process.env.ALLOWED_HOST
  await api('POST', 'search', body, 200, { host, origin: 'http://' + host })
  await api('POST', 'search', body, 403, { host, origin: publicOrigin })
  await api('POST', 'search', body, 200, { host: process.env.ALLOWED_HOST, origin: publicOrigin })
  await api('POST', 'search', body, 403, {
    host: '100.100.10.21:3210',
    origin: 'http://100.100.10.21:3210',
  })
})

test('Mismatched or cross-site origins cannot read personal data or trigger changes', async (t) => {
  const api = await serve(t)
  const other = { origin: 'https://third-party.invalid' }
  await api('GET', 'jobs/1', undefined, 403, other)
  await api('PATCH', 'jobs/1', { saved: true }, 403, other)
  await api('POST', 'sync', {}, 403, { 'Sec-Fetch-Site': 'cross-site' })
  await api('GET', 'status', undefined, 403, { host: 'other.invalid', origin: 'http://other.invalid' })
  assert.equal((await api<Job>('GET', 'jobs/1')).saved, false)
  assert.equal((await api<Status>('GET', 'status')).syncing, false)
})
