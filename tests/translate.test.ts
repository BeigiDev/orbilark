import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open, register, storeRows, transaction } from '../server/db.ts'
import { projectLanguage, normalize } from '../server/normalize.ts'
import { status, search } from '../server/search.ts'
import { translatePending } from '../server/translate.ts'
import type { Source, RawJob } from '../server/types.ts'
import { emptySearch } from '../shared/model.ts'

const board: Source = {
  vertical: 'freelance',
  id: 'fr',
  name: 'Atelier',
  homepage: 'https://example.test/',
  intervalHours: 6,
  fetch: async () => [],
}
const now = new Date().toISOString()
const brief: RawJob = {
  externalId: '1',
  contact: 'Platform',
  title: 'Un artiste',
  description: 'Pour une exposition',
  url: board.homepage + '1',
  language: 'fr',
  market: 'France',
  company: 'Atelier',
  postedAt: now,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
}
const filters = { ...emptySearch, vertical: 'freelance' as const }

test('Translation preserves source search, work eligibility, categories and cached results across refreshes', async (t) => {
  const db = open(':memory:')
  t.after(() => db.close())
  register(db, [board])
  const save = (...items: RawJob[]) =>
    transaction(db, () =>
      storeRows(
        db,
        board,
        items.map((r) => normalize(r)!),
        now,
      ),
    )
  save(brief, {
    ...brief,
    title: 'Copy editor',
    language: 'en',
    description: 'Proofread',
    externalId: '2',
    contact: 'Email',
    url: board.homepage + '2',
  })
  assert.equal(status(db, false, 'freelance').coverage?.pending, 1)
  const result = await translatePending(db, (language) => ({
    async run(batch) {
      assert.equal(language, 'fr')
      assert.deepEqual(batch, [[brief.title, brief.description]])
      return [['Photographer', 'Gallery exhibition']]
    },
    close() {},
  }))
  assert.deepEqual(result, { translated: 1, failed: [], missing: [] })
  const find = () => search(db, { ...filters, q: 'Gallery', market: 'France', language: 'fr' })
  const job = find().jobs[0]
  assert.equal(job.original?.description, brief.description)
  assert.equal(job.title, 'Photographer')
  assert.equal(job.category, 'Photography')
  assert.equal(search(db, { ...filters, q: 'artiste' }).jobs[0].id, job.id)
  assert.equal(search(db, { ...filters, country: 'France' }).total, 0)
  assert.deepEqual(
    search(db, { ...filters, direct: true }).jobs.map((j) => j.contact),
    ['Email'],
  )
  assert.equal(status(db, false, 'freelance').coverage?.translated, 1)
  save({ ...brief, salary: 'EUR 600' })
  assert.equal(find().jobs[0].salary, 'EUR 600')
  save({ ...brief, description: 'Nouvelle annonce' })
  assert.equal(find().total, 0)
  assert.equal(search(db, { ...filters, q: 'nouvelle' }).total, 1)
  assert.equal(status(db, false, 'freelance').coverage?.pending, 1)
})

test('Unsupported, failed and superseded translations leave the newer brief available for retry', async (t) => {
  const db = open(':memory:')
  t.after(() => db.close())
  register(db, [board])
  const save = (row: RawJob) => transaction(db, () => storeRows(db, board, [normalize(row)!], now))
  save(brief)
  assert.deepEqual((await translatePending(db, () => undefined)).missing, ['fr'])
  assert.deepEqual(
    (await translatePending(db, () => ({ run: async () => [['', '']], close() {} }))).failed,
    ['fr'],
  )
  const result = await translatePending(db, () => ({
    async run() {
      save({ ...brief, title: 'Nouveau titre' })
      return [['Obsolete', 'Old text']]
    },
    close() {},
  }))
  assert.equal(result.translated, 0)
  assert.equal(search(db, { ...filters, q: 'Obsolete' }).total, 0)
  assert.equal(search(db, filters).jobs[0].title, 'Nouveau titre')
})

test('Project language respects scripts, multilingual board hints and short English technical titles', () => {
  assert.equal(projectLanguage('Senior SEO Consultant', ''), 'en')
  assert.equal(projectLanguage('مطلوب مصمم مواقع', 'تصميم', 'ar'), 'ar')
  assert.equal(projectLanguage('طراحی وب سایت', 'پروژه', 'fa'), 'fa')
  assert.equal(projectLanguage('デザインを作る', ''), 'ja')
  assert.equal(projectLanguage('Създаване на карта', '', 'bg'), 'bg')
  assert.equal(projectLanguage('Website', 'ওয়েবসাইট তৈরি'), 'bn')
  assert.equal(projectLanguage('Création de logo', '', 'fr'), 'fr')
})
