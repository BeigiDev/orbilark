import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { open, register, storeRows, transaction } from '../server/db.ts'
import { getJob, search, status } from '../server/search.ts'
import { sync } from '../server/ingest.ts'
import { normalize } from '../server/normalize.ts'
import { answer } from '../server/chat.ts'
import type { Source, RawJob } from '../server/types.ts'
import { emptySearch, stageLabel, type Search } from '../shared/model.ts'

const raw: RawJob = {
  externalId: 'a',
  title: 'Python developer',
  company: 'Project Studio',
  url: 'https://example.test/1',
  workplace: 'Remote',
  location: 'Worldwide',
  description: 'Build a search engine',
  postedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
}
const lead: RawJob = { ...raw, employment: 'Freelance', contact: 'Email', salary: '$1500 per project' }
const board: Source = {
  id: 'jobs-test',
  name: 'Jobs',
  intervalHours: 12,
  homepage: 'https://example.test',
  fetch: async () => [raw],
}
const client: Source = {
  ...board,
  id: 'projects-test',
  name: 'Briefs',
  vertical: 'freelance',
  allowEmpty: true,
  fetch: async () => [
    lead,
    { ...lead, url: 'https://example.test/2', externalId: 'b', contact: 'Reply', salary: '' },
  ],
}
const projects: Search = { ...emptySearch, vertical: 'freelance' }

test('The v1 migration preserves legacy job IDs, tracker data, worldwide labels and full-text results', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbilark-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'upgrade.sqlite')
  const old = new DatabaseSync(file)
  old.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'))
  old.exec(
    "INSERT INTO sources(id,name,homepage,interval) VALUES ('jobs-test','Jobs','https://example.test',12); INSERT INTO jobs(id,firstSeen,saved,stage,notes) VALUES(88,'2026-01-01',1,'Offer','Private')",
  )
  old
    .prepare(
      'INSERT INTO listings(id,job,source,externalId,urlKey,signature,payload,lastSeen) VALUES(41,88,?,?,?,?,?,?)',
    )
    .run(board.id, 'a', raw.url, 'old', JSON.stringify(normalize(raw)), new Date().toISOString())
  old.exec(
    "UPDATE jobs SET preferred=41; INSERT INTO keywords(rowid,title) VALUES(41,'Python developer')",
  )
  old.close()
  const db = open(file)
  const job = search(db, { ...emptySearch, q: 'Python', worldwide: true, scope: 'saved' }).jobs[0]
  assert.equal(job.id, 88)
  assert.equal(job.vertical, 'jobs')
  assert.equal(job.workplace, 'Remote')
  assert.equal(job.notes, 'Private')
  assert.equal(job.stage, 'Offer')
  assert.equal(status(db, false, 'freelance').total, 0)
  db.close()
  const again = open(file)
  assert.equal(again.prepare('PRAGMA user_version').get()?.user_version, 4)
  again.close()
})

test('Matching URLs, search, contact facets, pitches and closed leads stay in the right vertical', async (t) => {
  const db = open(':memory:')
  t.after(() => db.close())
  assert.deepEqual(await sync(db, [board, client]), { succeeded: 2, failed: 0 })
  const found = search(db, { ...projects, contact: 'Email', q: 'Python' })
  assert.equal(found.total, 1)
  assert.deepEqual(found.contactCounts, { Email: 1, Reply: 1 })
  assert.equal(search(db, { ...projects, salary: true }).total, 1)
  const id = found.jobs[0].id
  assert.notEqual(search(db, emptySearch).jobs[0].id, id)
  db.prepare("UPDATE jobs SET stage='Applied',saved=1,notes='private' WHERE id=?").run(id)
  assert.equal(status(db, false).applications, 0)
  assert.equal(status(db, false, 'freelance').stageCounts.Applied, 1)
  assert.equal(stageLabel('freelance', 'Applied'), 'Pitch sent')
  assert.equal(search(db, { ...emptySearch, scope: 'saved' }).total, 0)
  db.prepare('UPDATE sources SET next=NULL WHERE id=?').run(client.id)
  assert.deepEqual(
    await sync(db, [
      board,
      {
        ...client,
        fetch: async (closed) => {
          closed?.add('a')
          return []
        },
      },
    ]),
    { succeeded: 1, failed: 0 },
  )
  assert.equal(getJob(db, id)?.active, false)
  assert.equal(search(db, { ...projects, scope: 'applications' }).jobs[0].notes, 'private')
  assert.equal(search(db, projects).total, 1)
  assert.equal(search(db, emptySearch).total, 1)
  assert.throws(() => register(db, [{ ...client, vertical: 'jobs' }]))
  assert.throws(() =>
    transaction(db, () => storeRows(db, client, [normalize(raw)!], new Date().toISOString())),
  )
})

test('Local assistant routes explicit freelance searches to projects and limits contact instructions to the original post', async (t) => {
  const db = open(':memory:')
  t.after(() => db.close())
  const original = process.env.CHAT_BASE_URL
  const ollama = process.env.OLLAMA_URL
  delete process.env.CHAT_BASE_URL
  delete process.env.OLLAMA_URL
  t.after(() => {
    if (original) process.env.CHAT_BASE_URL = original
    if (ollama) process.env.OLLAMA_URL = ollama
  })
  await sync(db, [board, client])
  const reply = await answer(db, 'Find freelance projects with email contact', {
    ...emptySearch,
    workplace: ['Remote'],
  })
  assert.equal(reply.total, 1)
  assert.equal(reply.jobs?.[0].vertical, 'freelance')
  assert.equal(reply.jobs?.[0].contact, 'Email')
  const guidance = await answer(db, 'How do I contact the poster?', projects, reply.jobs?.[0].id)
  assert.match(guidance.text, /email instructions/i)
})
