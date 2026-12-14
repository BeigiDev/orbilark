import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { answer, provider } from '../server/answer.ts'
import { chat, open, save } from '../server/store.ts'

function isolate(t: TestContext) {
  for (const name of ['CHAT_BASE_URL', 'CHAT_MODEL', 'CHAT_API_KEY', 'OLLAMA_URL', 'OLLAMA_MODEL']) {
    const value = process.env[name]
    delete process.env[name]
    t.after(() => {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    })
  }
  const db = open(':memory:')
  t.after(() => db.close())
  return db
}

test('Incomplete or unsafe chat endpoints never receive questions or fall through to another provider', async (t) => {
  const db = isolate(t)
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network disabled')
  })
  const ask = async () =>
    answer(db, { scope: 'jobs', message: 'Data analyst' }, [], new AbortController().signal)
  assert.equal((await ask()).provider, 'Local')
  process.env.OLLAMA_URL = 'http://localhost:11434'
  process.env.CHAT_BASE_URL = 'https://example.test/v1'
  process.env.CHAT_API_KEY = 'fixture'
  assert.equal(provider().provider, 'Local')
  assert.equal((await ask()).provider, 'Local')
  process.env.CHAT_MODEL = 'example-model'
  delete process.env.CHAT_API_KEY
  assert.equal((await ask()).provider, 'Local')
  process.env.CHAT_API_KEY = 'fixture'
  for (const input of [
    '',
    'http://example.test/v1',
    'https://user@example.test/v1',
    'https://example.test/v1?x=y',
    'https://example.test/v1#foo',
    'invalid',
  ]) {
    process.env.CHAT_BASE_URL = input
    assert.equal(provider().provider, 'Local')
    assert.equal((await ask()).provider, 'Local')
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('Local turns stay local after configuration, including private scopes and reloaded history', async (t) => {
  const db = isolate(t)
  const ask = { scope: 'jobs', message: 'Private local question' } as const
  const local = await answer(db, ask, [], new AbortController().signal)
  const previous = save(db, ask, undefined, local)
  assert.ok(previous.messages.every((m) => m.localOnly))
  db.prepare("UPDATE messages SET provider='unrecognized' WHERE role='assistant'").run()
  const restored = chat(db, previous.id)!
  assert.equal(restored.messages[1].provider, 'Previous provider')
  assert.equal(restored.messages[1].text, local.text)
  process.env.CHAT_BASE_URL = 'https://example.test/v1/'
  process.env.CHAT_API_KEY = 'fixture'
  process.env.CHAT_MODEL = 'example-model'
  assert.deepEqual(provider(), { provider: 'Responses API', model: 'example-model' })
  const sent: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    sent.push({ url: url.href, init })
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Good' }] }],
    })
  })
  const signal = new AbortController().signal
  await answer(db, { ...ask, localOnly: true }, [], signal)
  await answer(db, { ...ask, scope: 'documents' }, [], signal)
  await answer(db, { ...ask, scope: 'all' }, [], signal)
  assert.equal(sent.length, 0)
  const result = await answer(
    db,
    { scope: 'jobs', message: 'Public question' },
    restored.messages,
    signal,
  )
  assert.equal(result.provider, 'Responses API')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, 'https://example.test/v1/responses')
  assert.equal(sent[0].init.redirect, 'error')
  const body = String(sent[0].init.body)
  assert.equal(JSON.parse(body).store, false)
  assert.equal(JSON.parse(body).model, 'example-model')
  assert.doesNotMatch(body, /fixture|Private local question/)
})

test('An explicit Ollama configuration handles generated replies without API credentials', async (t) => {
  const db = isolate(t)
  process.env.OLLAMA_URL = 'http://127.0.0.1:11434'
  let target = ''
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    target = url.href
    assert.equal(new Headers(init.headers).get('authorization'), null)
    return Response.json({ message: { content: 'Example' } })
  })
  const result = await answer(
    db,
    { scope: 'jobs', message: 'Find roles' },
    [],
    new AbortController().signal,
  )
  assert.equal(target, 'http://127.0.0.1:11434/api/chat')
  assert.equal(result.provider, 'Ollama')
})
