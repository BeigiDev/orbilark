import { test } from 'node:test'
import assert from 'node:assert/strict'
import { persist, restoreThreads, type Thread } from '../src/conversations.ts'
import { commitImport, exportBrowser, previewImport } from '../src/transfer.ts'
import { emptySearch } from '../shared/model.ts'

class Local implements Storage {
  values = new Map<string, string>()
  get length() {
    return this.values.size
  }
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
  removeItem(key: string) {
    this.values.delete(key)
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null
  }
  clear() {
    this.values.clear()
  }
}
const thread: Thread = {
  id: '123-456',
  updated: 12,
  name: 'Interview',
  pinned: true,
  draft: 'A draft',
  messages: [
    { role: 'assistant', at: 10, text: 'Here is a match.', provider: 'Local', search: emptySearch },
  ],
}
function fixture() {
  const from = new Local()
  persist(from, thread)
  from.setItem('rove-grid', 'true')
  from.setItem(
    'rove-presets',
    JSON.stringify([
      { name: 'Projects', criteria: { vertical: 'freelance', exclude: { market: ['France'] } } },
    ]),
  )
  from.setItem('unknown', 'PRIVATE')
  from.setItem('rove-other', 'PRIVATE')
  return exportBrowser(from)
}

test('Browser transfer preserves drafts, citations, layout, legacy searches and exclusions', () => {
  const target = new Local()
  const text = fixture()
  assert.doesNotMatch(text, /PRIVATE/)
  const plan = previewImport(target, text)
  assert.equal(plan.writes.length, 3)
  assert.equal(target.length, 0)
  commitImport(target, plan)
  assert.equal(target.getItem('rove-grid'), 'true')
  assert.deepEqual(restoreThreads(target), [thread])
  const criteria = JSON.parse(target.getItem('rove-presets')!)[0].criteria
  assert.equal(criteria.vertical, 'freelance')
  assert.deepEqual(criteria.exclude.market, ['France'])
  assert.deepEqual(criteria.specialty, [])
  assert.equal(previewImport(target, text).writes.length, 0)
})

test('Existing conversations, layout and same-name presets win conflicts', () => {
  const target = new Local()
  persist(target, { ...thread, draft: 'Keep this' })
  target.setItem('rove-grid', 'false')
  target.setItem('rove-presets', JSON.stringify([{ name: 'Projects', criteria: { q: 'existing' } }]))
  const incoming = JSON.parse(fixture())
  incoming.presets.push({ name: 'New', criteria: { q: 'new' } })
  const plan = previewImport(target, JSON.stringify(incoming))
  assert.equal(plan.skipped, 3)
  commitImport(target, plan)
  assert.equal(restoreThreads(target)[0].draft, 'Keep this')
  assert.equal(target.getItem('rove-grid'), 'false')
  assert.deepEqual(
    JSON.parse(target.getItem('rove-presets')!).map((p: { name: string }) => p.name),
    ['Projects', 'New'],
  )
})

test('Import rejects malformed searches, foreign keys and poisoned chat metadata', () => {
  const target = new Local()
  const invalid = [
    '{}',
    'not JSON',
    fixture().replace('"market"', '"__proto__"'),
    fixture().replace('"assistant"', '"other"'),
    fixture().replace('"123-456"', '"../../test"'),
    fixture().replace('"worldwide":false', '"worldwide":35'),
  ]
  for (const value of invalid) assert.throws(() => previewImport(target, value))
  assert.equal(target.length, 0)
})

test('Concurrent edits and quota failures do not replace or partially import browser records', () => {
  const target = new Local()
  target.setItem('rove-presets', '[]')
  const plan = previewImport(target, fixture())
  target.setItem('rove-grid', 'false')
  assert.throws(() => commitImport(target, plan))
  assert.equal(target.getItem('rove-grid'), 'false')
  assert.equal(target.getItem('rove-presets'), '[]')
  target.removeItem('rove-grid')
  target.setItem = (key, value) => {
    if (key.startsWith('rove-conversation')) throw Error('quota')
    target.values.set(key, value)
  }
  assert.throws(() => commitImport(target, plan), /quota/)
  assert.equal(target.length, 1)
  assert.equal(target.getItem('rove-presets'), '[]')
})

test('Older provider identifiers do not prevent import or recovery of the original reply', () => {
  const original = JSON.parse(fixture())
  const reply = original.threads[0].messages[0]
  reply.provider = 'Previous service'
  reply.model = 'Prior model'
  const storage = new Local()
  commitImport(storage, previewImport(storage, JSON.stringify(original)))
  const [fromImport] = restoreThreads(storage)
  assert.equal(fromImport.messages[0].text, reply.text)
  assert.equal(fromImport.messages[0].provider, undefined)
  assert.equal(fromImport.messages[0].model, undefined)
  storage.setItem('rove-conversation-v1-' + thread.id, JSON.stringify(original.threads[0]))
  assert.equal(restoreThreads(storage)[0].messages[0].provider, undefined)
  assert.doesNotMatch(exportBrowser(storage), /Previous service|Prior model/)
})
