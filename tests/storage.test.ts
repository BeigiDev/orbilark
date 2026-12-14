import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expire, open, register, storeRows, transaction, type DB } from '../server/db.ts'
import { recover, sync } from '../server/ingest.ts'
import { normalize } from '../server/normalize.ts'
import { getCountries, getJob, search, status } from '../server/search.ts'
import type { RawJob, Source } from '../server/types.ts'
import { emptySearch, pageSize, type Search } from '../shared/model.ts'

const clock = Date.now()
const day = 86_400_000
const time = (days = 0) => new Date(clock + days * day).toISOString()
const source = (id: string, complete = false): Source => ({
  id,
  name: id,
  intervalHours: 8,
  complete,
  homepage: 'https://board.example.org/',
  fetch: async () => [],
})

function role(id: string, patch: Partial<RawJob> = {}): RawJob {
  return {
    externalId: id,
    url: 'https://jobs.example.org/' + id,
    company: 'Studio',
    title: 'Senior Software Engineer',
    workplace: 'Remote',
    location: 'Canada',
    employment: 'Full time',
    description: 'Build tools with Python.',
    postedAt: time(-1),
    ...patch,
  }
}

function setup(t: TestContext, ...sources: Source[]) {
  const db = open(':memory:')
  t.after(() => db.close())
  register(db, sources)
  return db
}

function put(db: DB, feed: Source, rows: RawJob[], now = time()) {
  transaction(db, () =>
    storeRows(
      db,
      feed,
      rows.map((row) => normalize(row)!),
      now,
    ),
  )
}

const find = (db: DB, patch: Partial<Search> = {}) => search(db, { ...emptySearch, ...patch })

test('Matching URLs ignore tracking parameters but preserve links, distinct roles and user state', (t) => {
  const first = source('first')
  const second = source('second', true)
  const db = setup(t, first, second)
  const original = role('original', { url: 'https://jobs.example.org/1?b=1&a=2&utm_source=feed' })
  put(db, first, [original])
  const id = find(db).jobs[0].id
  db.prepare("UPDATE jobs SET saved=1,stage='Interview',notes='Follow up' WHERE id=?").run(id)
  const updated = role('copy', {
    url: 'https://jobs.example.org/1?a=2&ref=copy&b=1',
    title: 'Principal Software Engineer',
    postedAt: time(),
  })
  put(db, second, [updated])
  assert.equal(find(db).total, 1)
  assert.equal(getJob(db, id)?.url, updated.url)
  assert.equal(getJob(db, id)?.saved, true)
  const other = role('other', { location: 'Brazil' })
  put(db, second, [other], time(1))
  assert.equal(find(db).total, 2)
  assert.equal(getJob(db, id)?.url, original.url)
  assert.equal(find(db, { scope: 'applications', stage: 'Interview' }).jobs[0].notes, 'Follow up')
  assert.equal(find(db, { scope: 'applications', stage: 'Offer' }).total, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Title, employer and location coalesce matching sources but permit repeated positions on one board', (t) => {
  const first = source('first')
  const second = source('second')
  const db = setup(t, first, second)
  put(db, first, [role('one'), role('two')])
  put(db, second, [
    role('three', { company: ' STUDIO ', title: 'Senior   Software Engineer' }),
    role('four', { location: 'Australia' }),
  ])
  assert.equal(find(db).total, 3)
  assert.equal(
    status(db, false).sources.reduce((sum, s) => sum + s.count, 0),
    4,
  )
})

test('An idempotent upsert replaces the FTS and country rows and preserves the original job identity', (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  const original = role('one')
  put(db, feed, [original], time(-2))
  const id = find(db).jobs[0].id
  put(db, feed, [original], time(-1))
  assert.equal(getJob(db, id)?.lastSeen, time(-1))
  assert.equal(getJob(db, id)?.firstSeen, time(-2))
  assert.equal(find(db, { q: 'Pyth' }).total, 1)
  put(db, feed, [
    role('one', { location: 'Japan', description: 'Build C++ tools for embedded systems.' }),
  ])
  assert.equal(find(db, { q: 'Python' }).total, 0)
  assert.equal(find(db, { q: 'C++ embedded', sort: 'Relevance' }).jobs[0].id, id)
  assert.deepEqual(getCountries(db), ['Japan'])
  assert.equal(db.prepare('SELECT count(*) n FROM keywords').get()!.n, 1)
})

test('Search combines country or worldwide eligibility, remote aliases and independent facets', (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  put(db, feed, [
    role('one', { location: 'Worldwide', salary: 'USD 80,000' }),
    role('two', {
      title: 'Junior Product Designer',
      employment: 'Contract',
      description: 'Figma prototypes',
    }),
    role('three', { workplace: 'Hybrid', location: 'Germany', postedAt: time(-12) }),
    role('four', { workplace: 'On-site', postedAt: '' }),
  ])
  assert.equal(find(db, { q: 'Wfh' }).total, 2)
  for (const term of ['WFE', 'WFA', 'work from anywhere', 'worldwide']) {
    assert.equal(find(db, { q: term + ' Python' }).total, 1)
  }
  assert.equal(find(db, { q: 'work from home Figma' }).jobs[0].externalId, 'two')
  assert.equal(find(db, { country: 'canada' }).total, 3)
  assert.equal(find(db, { country: 'Germany' }).total, 2)
  assert.equal(find(db, { country: 'France' }).total, 1)
  assert.equal(find(db, { salary: true }).total, 1)
  assert.equal(find(db, { days: 7 }).total, 2)
  const filtered = find(db, { workplace: ['Remote'], category: ['Engineering'] })
  assert.equal(filtered.total, 1)
  assert.deepEqual(filtered.facets.category, { Engineering: 1, Design: 1 })
  assert.deepEqual(filtered.facets.workplace, { Remote: 1, Hybrid: 1, 'On-site': 1 })
  assert.deepEqual(filtered.facets.employment, { 'Full-time': 1 })
  assert.equal(find(db, { workplace: ['Hybrid', 'On-site'] }).total, 2)
  assert.equal(find(db, { source: ["' OR 1 = 1 --"] }).total, 0)
  assert.equal(find(db, { q: '" ( ** : -' }).total, 0)
})

test('Equal post dates have a deterministic tie breaker across result pages', (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  put(
    db,
    feed,
    Array.from({ length: pageSize + 3 }, (_, i) => role(String(i))),
  )
  const a = find(db)
  const b = find(db, { page: 2 })
  assert.equal(a.jobs.length, pageSize)
  assert.equal(b.jobs.length, 3)
  assert.equal(b.total, a.total)
  assert.equal(new Set([...a.jobs, ...b.jobs].map((job) => job.id)).size, pageSize + 3)
})

test('Only complete snapshots close missing listings and closed jobs remain in personal views', (t) => {
  for (const complete of [false, true]) {
    const feed = source('example', complete)
    const db = setup(t, feed)
    const rows = [role('visible'), role('missing')]
    put(db, feed, rows, time(-1))
    const id = find(db).jobs.find((job) => job.externalId === 'missing')!.id
    db.prepare("UPDATE jobs SET saved=1,stage='Applied',notes='Review' WHERE id=?").run(id)
    put(db, feed, [rows[0]])
    assert.equal(find(db).total, complete ? 1 : 2)
    assert.equal(find(db, { scope: 'saved' }).jobs[0].active, !complete)
    assert.equal(find(db, { scope: 'applications' }).jobs[0].id, id)
    put(db, feed, rows, time(1))
    assert.equal(getJob(db, id)?.active, true)
    assert.equal(getJob(db, id)?.notes, 'Review')
  }
})

test('Deadline and stale-feed expiry hide listings, purge disposable FTS rows and protect private notes', (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  put(db, feed, [role('expired', { expiresAt: time(-1) }), role('notes'), role('temporary')])
  assert.equal(find(db).total, 2)
  const id = find(db).jobs.find((job) => job.externalId === 'notes')!.id
  db.prepare("UPDATE jobs SET notes='Personal follow-up' WHERE id=?").run(id)
  expire(db, new Date(time(31)))
  assert.equal(find(db).total, 0)
  assert.equal(getJob(db, id)?.notes, 'Personal follow-up')
  assert.equal(getJob(db, id)?.active, false)
  assert.equal(db.prepare('SELECT count(*) n FROM keywords').get()!.n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM countries').get()!.n, 1)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('An invalid stage rolls back the full transaction including newly indexed jobs', (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  assert.throws(
    () =>
      transaction(db, () => {
        storeRows(db, feed, [normalize(role('one'))!], time())
        db.exec("UPDATE jobs SET stage='Malformed'")
      }),
    /CHECK constraint/,
  )
  assert.equal(find(db).total, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM keywords').get()!.n, 0)
  put(db, feed, [role('two')])
  assert.equal(find(db).total, 1)
})

test('Concurrent syncs share a claim and sequential attempts respect the source interval', async (t) => {
  const feed = source('sample')
  const db = setup(t, feed)
  const pending = Promise.withResolvers<RawJob[]>()
  const fetch = t.mock.fn(() => pending.promise)
  feed.fetch = fetch
  const active = sync(db, [feed])
  assert.equal(status(db, false).syncing, true)
  assert.deepEqual(await sync(db, [feed]), { succeeded: 0, failed: 0 })
  pending.resolve([role('one')])
  assert.deepEqual(await active, { succeeded: 1, failed: 0 })
  assert.deepEqual(await sync(db, [feed]), { succeeded: 0, failed: 0 })
  assert.equal(fetch.mock.callCount(), 1)
  const result = status(db, false)
  assert.equal(result.syncing, false)
  const [s] = result.sources
  assert.equal(Date.parse(s.next!) - Date.parse(s.lastAttempt!), feed.intervalHours * 3600_000)
})

test('Empty, malformed and failed snapshots preserve earlier jobs while healthy sources proceed', async (t) => {
  const healthy = source('healthy')
  const incomplete = source('incomplete', true)
  const empty = source('empty', true)
  const error = source('error')
  const feeds = [healthy, incomplete, empty, error]
  const db = setup(t, ...feeds)
  put(db, incomplete, [role('one')], time(-1))
  put(db, empty, [role('two', { title: 'Editor' })], time(-1))
  healthy.fetch = async () => [role('new', { title: 'Accountant' })]
  incomplete.fetch = async () => [role('unsupported'), role('invalid', { url: 'javascript:void(0)' })]
  error.fetch = async () => {
    throw Error('private diagnostic detail')
  }
  assert.deepEqual(await sync(db, feeds), { succeeded: 1, failed: 3 })
  assert.deepEqual(
    find(db)
      .jobs.map((j) => j.externalId)
      .sort(),
    ['new', 'one', 'two'],
  )
  const failed = status(db, false).sources.filter((s) => s.error)
  assert.equal(failed.length, 3)
  assert.doesNotMatch(JSON.stringify(failed), /private diagnostic detail/)
})

test('Recovery releases abandoned claims while a recent sync remains in progress', (t) => {
  const db = setup(t, source('old'), source('current'))
  const start = db.prepare('INSERT INTO runs(source,started) VALUES(?,?)')
  start.run('old', time(-1))
  start.run('current', time())
  db.prepare('UPDATE sources SET next=?').run(time(1))
  recover(db)
  const feeds = status(db, false).sources
  const old = feeds.find((s) => s.id === 'old')!
  const current = feeds.find((s) => s.id === 'current')!
  assert.equal(old.running, 0)
  assert.match(old.error!, /interrupted/i)
  assert.equal(old.next, null)
  assert.equal(current.running, 1)
  assert.equal(current.next, time(1))
})

test('The SQLite file survives a restart and retains the search index and tracked state', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'rove-storage-'))
  t.after(() => rmSync(home, { force: true, recursive: true }))
  const filename = join(home, 'jobs.db')
  const feed = source('sample')
  const initial = open(filename)
  try {
    register(initial, [feed])
    put(initial, feed, [role('one')])
    initial.exec("UPDATE jobs SET saved=1, stage='Applied'")
  } finally {
    initial.close()
  }
  const reopened = open(filename)
  try {
    const saved = find(reopened, { q: 'Python', scope: 'saved' })
    assert.equal(saved.jobs[0].stage, 'Applied')
    assert.equal(status(reopened, false).applications, 1)
  } finally {
    reopened.close()
  }
})

test('An exact listing URL takes priority when two different openings have the same title and location', (t) => {
  const careers = source('careers')
  const board = source('board')
  const db = setup(t, careers, board)
  put(db, careers, [role('a'), role('b')])
  const target = find(db).jobs.find((job) => job.externalId === 'b')!
  db.prepare('UPDATE jobs SET saved=1 WHERE id=?').run(target.id)
  const copy = role('copy', { url: target.url + '?utm_source=board', postedAt: time() })
  put(db, board, [copy])
  const saved = find(db, { scope: 'saved' }).jobs
  assert.equal(saved.length, 1)
  assert.equal(saved[0].url, copy.url)
  assert.equal(find(db).total, 2)
})
