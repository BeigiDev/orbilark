import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { open, transaction, writer, split } from '../server/store.ts'
import { retrieve, overview } from '../server/retrieve.ts'
import { refresh } from '../server/sync.ts'
import { fill, coverage } from '../server/vectors.ts'
import { shutdown } from '../server/embeddings.ts'
import type { Message } from '../shared/model.ts'

test('Chunking preserves context and FTS search finds late terms in a single document', async (t) => {
  const db = open(':memory:')
  t.after(() => db.close())
  const text = 'An example sentence about benefits. '.repeat(130) + 'The reimbursement code is MX238.'
  const chunks = split(text)
  assert.ok(chunks.length > 3)
  assert.ok(chunks[0].includes(chunks[1].slice(0, 100)))
  const add = writer(db)
  const id = transaction(db, () => add({ text, title: 'Guide', source: 'Text' }))
  add({ text: 'MX238 is also mentioned here.', title: 'Other', source: 'Text' })
  const answer = await retrieve(db, { scope: id, message: 'MX238' })
  assert.equal(answer.length, 1)
  assert.equal(answer[0].id, id)
  assert.match(answer[0].passage, /reimbursement code/)
  assert.ok(answer[0].section > 1)
  assert.equal(overview(db, id).stats.documents, 1)
})

test('Read-only Orbilark sync follows updates and closures, with geography and no tracker data', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-'))
  const file = join(folder, 'sample.sqlite')
  const upstream = new DatabaseSync(file)
  const db = open(':memory:')
  t.after(() => {
    db.close()
    upstream.close()
    rmSync(folder, { recursive: true })
  })
  upstream.exec(`CREATE TABLE jobs(id,preferred,notes);
 CREATE TABLE listings(id,source,payload,open,expires);
 CREATE TABLE sources(id,name,enabled);
 INSERT INTO sources VALUES('jobs','Example Feed',1)`)
  for (let i = 1; i <= 3; i++) {
    const payload = {
      title: i === 3 ? 'Remote office assistant' : 'Python Engineer',
      company: 'Studio ' + i,
      url: 'https://example.test/' + i,
      category: i === 3 ? 'Other' : 'Engineering',
      workplace: 'Remote',
      location: 'Canada',
      countries: ['Canada'],
      worldwide: i !== 2,
      tags: [],
      salary: '',
      description: 'Build with Python. Learn about platform tools.',
    }
    upstream.prepare('INSERT INTO jobs VALUES(?,?,?)').run(i, i, 'PRIVATE')
    upstream.prepare("INSERT INTO listings VALUES(?,'jobs',?,1,'')").run(i, JSON.stringify(payload))
  }
  assert.equal(refresh(db, file), 3)
  const ask = { scope: 'jobs' as const, message: 'Find worldwide remote Python engineering roles' }
  const found = await retrieve(db, ask)
  assert.equal(found.length, 1)
  assert.match(found[0].title, /Studio 1/)
  assert.doesNotMatch(JSON.stringify(found), /PRIVATE/)
  const canada = await retrieve(db, { ...ask, message: 'Python engineering in Canada' })
  assert.equal(canada.length, 2)
  const id = found[0].id
  const first = db.prepare('SELECT id FROM pieces WHERE doc=?').get(id)
  refresh(db, file)
  assert.deepEqual(db.prepare('SELECT id FROM pieces WHERE doc=?').get(id), first)
  upstream.exec(
    "UPDATE listings SET payload=json_set(payload,'$.description','Docker automation') WHERE id=1",
  )
  refresh(db, file)
  assert.equal((await retrieve(db, { ...ask, message: 'Docker' }))[0].id, id)
  upstream.exec('UPDATE listings SET open=0 WHERE id=1')
  assert.equal(refresh(db, file), 2)
  assert.equal((await retrieve(db, ask)).length, 0)
  const prev = { role: 'assistant', sources: canada, scope: 'jobs' } as Message
  assert.deepEqual(await retrieve(db, { ...ask, message: 'Compare those roles' }, [prev]), [])
  assert.equal(db.prepare('SELECT count(*) n FROM countries').get()?.n, 2)
})

test(
  'MiniLM retrieves a paraphrase without keyword overlap and removes vectors on deletion',
  { skip: process.env.ATLAS_TEST_ENCODER !== 'true' },
  async (t) => {
    const db = open(':memory:')
    t.after(() => {
      shutdown()
      db.close()
    })
    const add = writer(db)
    const id = add({
      title: 'Fictional onboarding handbook',
      source: 'Text',
      text: 'All new employees can work from home on Mondays and Thursdays. The equipment budget is 1730 euros. Book a train before visiting the Paris office.',
    })
    add({
      title: 'Fictional bakery',
      source: 'Text',
      text: 'The pastry chef ordered a new mixer for sourdough and croissants.',
    })
    await fill(db, new AbortController().signal)
    assert.equal(coverage(db).vectors, 2)
    const sources = await retrieve(db, { scope: 'documents', message: 'remote employment policy' })
    assert.equal(sources[0].id, id)
    assert.equal(sources[0].method, 'semantic')
    db.prepare('DELETE FROM documents WHERE id=?').run(id)
    assert.equal(coverage(db).vectors, 1)
    assert.equal(
      (await retrieve(db, { scope: 'documents', message: 'remote employment policy' })).length,
      0,
    )
  },
)
