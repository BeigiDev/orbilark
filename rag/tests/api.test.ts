import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { test, type TestContext } from 'node:test'
import { createApp } from '../server/api.ts'
import { open } from '../server/store.ts'
import type { Chat, ChatSummary, Citation, DocumentInfo } from '../shared/model.ts'

async function serve(t: TestContext) {
  const db = open(':memory:')
  const server = createApp(db, {
    offline: true,
    syncing: false,
    syncError: null,
    sync: () => assert.fail('Unexpected sync'),
    index: () => {},
  }).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  // Use native HTTP so we can mock all model fetches and override the Host header.
  return async function api<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    status = 200,
    extra: Record<string, string> = {},
  ): Promise<T> {
    const type = Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json'
    const payload = Buffer.isBuffer(body) ? body : JSON.stringify(body)
    const length = payload ? { 'content-length': Buffer.byteLength(payload) } : {}
    const req = request(origin + '/api/' + path, {
      method,
      agent: false,
      headers: { origin, 'content-type': type, ...length, ...extra },
    })
    const response = once(req, 'response')
    req.end(payload)
    const [res] = await response
    let content = ''
    for await (const chunk of res.setEncoding('utf8')) content += chunk
    assert.equal(res.statusCode, status, method + ' ' + path)
    const result = JSON.parse(content)
    if (status >= 400) assert.equal(typeof result.error, 'string')
    return result
  }
}

test('Document imports are searchable, deduplicated and removed from the index on deletion', async (t) => {
  const api = await serve(t)
  const data = { title: 'Guide', text: 'Hybrid schedule' }
  const doc = await api<DocumentInfo>('POST', 'documents', data, 201)
  const duplicate = await api<DocumentInfo>('POST', 'documents', data, 201)
  assert.equal(duplicate.id, doc.id)
  const upload = await api<DocumentInfo>(
    'POST',
    'upload?name=policy.txt',
    Buffer.from('Bilingual teams'),
    201,
  )
  assert.equal((await api<DocumentInfo[]>('GET', 'documents')).length, 2)
  const path = 'documents/' + upload.id
  assert.equal((await api<{ text: string }>('GET', path)).text, 'Bilingual teams')
  const search = async (scope: string | number) =>
    (await api<{ sources: Citation[] }>('POST', 'search', { message: 'Bilingual', scope })).sources
  assert.deepEqual(
    (await search('documents')).map((s) => s.id),
    [upload.id],
  )
  assert.deepEqual(await search(doc.id), [])
  await api('DELETE', path, {})
  await api('GET', path, undefined, 404)
  assert.deepEqual(await search('documents'), [])
})

test('Local questions stay private across retry, pinning and cloud follow-up with an invalid citation', async (t) => {
  const api = await serve(t)
  for (const [key, value] of Object.entries({
    CHAT_BASE_URL: 'https://example.test/v1',
    CHAT_MODEL: 'example-model',
    CHAT_API_KEY: 'test-key',
  })) {
    const original = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    sent.push(String(init.body))
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Incorrect evidence [9]' }] }],
    })
  })
  const { id: scope } = await api<DocumentInfo>(
    'POST',
    'documents',
    { title: 'Guide', text: 'Onboarding includes mentoring.' },
    201,
  )
  const ask = { message: 'PRIVATE QUESTION about mentoring', scope }
  const chat = await api<Chat>('POST', 'chat', ask)
  const path = 'chats/' + chat.id
  const pin = await api<ChatSummary>('PATCH', path, { pinned: true, title: 'Team' })
  assert.equal(pin.pinned, true)
  assert.deepEqual(await api('GET', 'chats'), [pin])
  const retry = { ...ask, chatId: chat.id, regenerate: true, localOnly: true }
  await api('POST', 'chat', { ...retry, message: 'different' }, 409)
  const updated = await api<Chat>('POST', 'chat', retry)
  assert.equal(updated.messages.length, 2)
  assert.equal(updated.messages[1].sources?.[0].id, scope)
  assert.equal(updated.messages[1].localOnly, true)
  assert.deepEqual(sent, [])
  const next = await api<Chat>('POST', 'chat', {
    scope,
    chatId: chat.id,
    message: 'Explain mentoring',
    localOnly: false,
  })
  assert.equal(sent.length, 1)
  assert.doesNotMatch(sent[0], /PRIVATE QUESTION|test-key/)
  assert.match(sent[0], /Onboarding includes mentoring/)
  assert.equal(next.messages.length, 4)
  assert.equal(next.messages[3].provider, 'Local')
  assert.match(next.messages[3].text, /\[1\]/)
  assert.doesNotMatch(next.messages[3].text, /Incorrect evidence/)
  assert.deepEqual(await api('GET', path), next)
  await api('DELETE', path, {})
  await api('GET', path, undefined, 404)
  assert.deepEqual(await api('GET', 'chats'), [])
})

test('Host, origin, type and payload checks reject invalid requests', async (t) => {
  const api = await serve(t)
  assert.deepEqual(await api('GET', 'health'), { ok: true })
  await api('GET', 'status', undefined, 403, {
    host: 'untrusted.invalid',
    origin: 'http://untrusted.invalid',
  })
  await api('GET', 'documents', undefined, 403, { origin: 'https://untrusted.invalid' })
  await api('POST', 'upload?name=file.txt', {}, 415)
  await api('POST', 'upload?name=file.exe', Buffer.from('data'), 400)
  await api('POST', 'documents', { title: 'empty', text: ' ' }, 400)
  for (const extra of [
    { limit: 11 },
    { scope: 0 },
    { message: '' },
    { history: [] },
    { localOnly: 'yes' },
  ])
    await api('POST', 'chat', { message: 'test', scope: 'all', ...extra }, 400)
  await api('POST', 'chat', { message: 'test', scope: 999 }, 404)
})
