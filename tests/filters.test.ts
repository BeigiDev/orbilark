import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open, register, storeRows, transaction } from '../server/db.ts'
import { normalize } from '../server/normalize.ts'
import { search } from '../server/search.ts'
import { emptySearch } from '../shared/model.ts'
import { selectGroup, evaluate } from '../shared/filters.ts'
import type { Source } from '../server/types.ts'
import { specialty } from '../server/specialties.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const board: Source = {
  id: 'a',
  name: 'A',
  homepage: 'https://example.test',
  intervalHours: 2,
  fetch: async () => [],
}
const other = { ...board, id: 'b', name: 'B' }
function row(title: string, country = 'France') {
  return normalize({
    title,
    externalId: title,
    url: 'https://example.test/' + title,
    company: 'Demo',
    location: country,
    workplace: 'Remote',
    description: 'Original text',
    postedAt: new Date().toISOString(),
  })!
}
test('Select all accepts new sources, unchecking excludes just one, and server and browser match', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'job-filter-'))
  const file = join(dir, 'jobs.db')
  const db = open(file)
  const writer = open(file)
  t.after(() => {
    db.close()
    writer.close()
    rmSync(dir, { recursive: true, force: true })
  })
  register(db, [board, other])
  transaction(db, () =>
    storeRows(
      db,
      board,
      [row('Senior Data Analyst'), row('3D Artist', 'Brazil')],
      new Date().toISOString(),
    ),
  )
  const all = { ...emptySearch, ...selectGroup(emptySearch, 'source', [], true) }
  assert.equal(search(db, all).total, 2)
  const excludeA = { ...all, ...selectGroup(all, 'source', ['a'], true) }
  const before = search(db, excludeA, '')
  assert.equal(before.total, 0)
  transaction(writer, () =>
    storeRows(writer, other, [row('Analytics Engineer', 'Canada')], new Date().toISOString()),
  )
  const after = search(db, excludeA, before.preview!.id)
  assert.notEqual(after.preview?.id, before.preview?.id)
  assert.equal(after.total, 1)
  assert.equal(after.jobs[0].specialty, 'Analytics engineering')
  assert.deepEqual(after.facets.source, { a: 2, b: 1 })
  const p = after.preview!
  assert.doesNotMatch(JSON.stringify(p), /Original text|Senior Data Analyst|notes|Demo/)
  for (const filters of [
    all,
    excludeA,
    { ...all, days: 1 },
    { ...all, country: 'Canada' },
    { ...all, exclude: { country: ['France', 'Brazil'] } },
    { ...all, specialty: ['Data analysis'] },
    { ...all, exclude: { specialty: ['Data analysis', 'Analytics engineering'] } },
    { ...all, include: { country: ['Canada', 'France'] } },
  ]) {
    const result = search(db, filters, p.id)
    assert.equal(result.preview, undefined)
    assert.equal(evaluate(p, filters).total, result.jobs.length)
  }
  assert.equal(search(db, { ...all, exclude: { country: ['Brazil', 'France'] } }).total, 1)
  assert.equal(search(db, { ...all, include: { country: ['Brazil', 'France'] } }).total, 2)
  assert.equal(search(db, { ...all, specialty: ['Data analysis'] }).total, 1)
  db.prepare('UPDATE jobs SET saved=1 WHERE id=?').run(after.jobs[0].id)
  assert.equal(search(db, excludeA, p.id).jobs[0].saved, true)
})
test('Specialty distinguishes analysis, infrastructure, creative work and AI', () => {
  const cases = {
    'Product Analyst': 'Product & growth analytics',
    'Staff Data Engineer': 'Data engineering',
    'Power BI Developer': 'Business intelligence',
    'Business Analyst': 'Business & systems analysis',
    'Machine Learning Engineer': 'Machine learning & AI',
    'LLM Engineer': 'Generative AI & LLMs',
    '3D Artist': '3D, animation & VFX',
    'AI Trainer': 'Data labeling & AI evaluation',
  }
  for (const [title, expected] of Object.entries(cases)) assert.equal(specialty(title), expected)
})
