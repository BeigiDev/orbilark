import { projectFields } from './normalize.ts'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import type { NormalizedJob, Source } from './types.ts'

export type DB = DatabaseSync
export const dbFile = resolve(process.env.DATA_DIR || 'data', 'rove.sqlite')
export function transaction<T>(db: DB, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = work()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function open(file = dbFile): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA cache_size=-64000; PRAGMA mmap_size=268435456;',
  )
  transaction(db, () => {
    const version = db.prepare('PRAGMA user_version').get()!.user_version
    if (version === 0) db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
    if (version === 0 || version === 1)
      db.exec(readFileSync(new URL('./verticals.sql', import.meta.url), 'utf8'))
    if (Number(version) < 3)
      db.exec(readFileSync(new URL('./multilingual.sql', import.meta.url), 'utf8'))
    if (Number(version) < 4) db.exec(readFileSync(new URL('./browser.sql', import.meta.url), 'utf8'))
    else if (version !== 4)
      throw Error('Unsupported database version. Check the release and your backup.')
  })
  return db
}

export function register(db: DB, sources: Source[]) {
  transaction(db, () => {
    db.exec('UPDATE sources SET enabled=0')
    const put = db.prepare(`INSERT INTO sources(id,name,homepage,interval,vertical) VALUES(?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, homepage=excluded.homepage,
        interval=excluded.interval, enabled=1 WHERE vertical=excluded.vertical`)
    for (const s of sources) {
      if (!put.run(s.id, s.name, s.homepage, s.intervalHours, s.vertical ?? 'jobs').changes)
        throw Error('A source ID cannot change vertical')
    }
    db.exec('UPDATE listings SET open=0 WHERE source IN (SELECT id FROM sources WHERE enabled=0)')
    selectPreferred(db)
  })
}

// Keep provider links intact for display. Strip tracking fields only for identity checks.
function identity(row: NormalizedJob) {
  const url = new URL(row.url)
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|ref$|source$|gh_src$)/i.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  const clean = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
  return [url.href, JSON.stringify([row.company, row.title, row.location, row.workplace].map(clean))]
}

// Saved and tracked jobs remain inspectable after all their postings close.
function selectPreferred(db: DB) {
  db.exec(`UPDATE jobs SET preferred=(
    SELECT id FROM listings WHERE listings.job=jobs.id
    ORDER BY open DESC,posted DESC,id ASC LIMIT 1
  )`)
}

export function expire(db: DB, time = new Date()) {
  const cutoff = new Date(+time - 30 * 86400000).toISOString()
  transaction(db, () => {
    db.prepare(
      `UPDATE listings SET open=0 WHERE open=1 AND
      ((expires<>'' AND expires<=?) OR lastSeen<?)`,
    ).run(time.toISOString(), cutoff)
    selectPreferred(db)
    // Drop old non-personal history, including its FTS rows.
    db.prepare(
      `DELETE FROM listings WHERE lastSeen<? AND job IN
      (SELECT id FROM jobs WHERE saved=0 AND stage='' AND notes='')`,
    ).run(cutoff)
    db.exec('DELETE FROM jobs WHERE NOT EXISTS (SELECT 1 FROM listings WHERE job=jobs.id)')
    db.prepare('DELETE FROM runs WHERE finished<?').run(cutoff)
    selectPreferred(db)
  })
}

/** Called inside a single source transaction, only after the entire response has been parsed. */
export function storeRows(
  db: DB,
  source: Source,
  rows: NormalizedJob[],
  now: string,
  closed?: ReadonlySet<string>,
) {
  const same = db.prepare('SELECT id,job,payload,english FROM listings WHERE source=? AND externalId=?')
  const similar = db.prepare(`SELECT job FROM listings WHERE vertical=? AND (urlKey=? OR
    (signature=? AND source<>? AND open=1 AND NOT EXISTS
    (SELECT 1 FROM listings x WHERE x.job=listings.job AND x.source=?))) ORDER BY (urlKey=?) DESC,id LIMIT 1`)
  const insertJob = db.prepare('INSERT INTO jobs(firstSeen) VALUES(?)')
  const replace =
    db.prepare(`INSERT INTO listings(job,source,externalId,urlKey,signature,payload,lastSeen,open,vertical,contact,market,language,english)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source,externalId) DO UPDATE SET
    urlKey=excluded.urlKey, signature=excluded.signature, payload=excluded.payload,
    lastSeen=excluded.lastSeen,open=excluded.open,contact=excluded.contact,market=excluded.market,language=excluded.language,english=excluded.english RETURNING id`)
  const touch = db.prepare('UPDATE listings SET lastSeen=?,open=? WHERE id=?')
  const deleteCountry = db.prepare('DELETE FROM countries WHERE listing=?')
  const putCountry = db.prepare('INSERT OR IGNORE INTO countries VALUES(?,?)')
  const index = keywordWriter(db)
  const vertical = source.vertical ?? 'jobs'
  for (const original of rows) {
    let row = original
    if (vertical === 'freelance' && (!row.contact || !row.postedAt || !row.expiresAt))
      throw Error('Incomplete freelance lead')
    const prev = same.get(source.id, row.externalId)
    const previous = prev?.english && JSON.parse(String(prev.payload))
    const retained =
      previous &&
      previous.title === row.title &&
      previous.description === row.description &&
      previous.language === row.language
        ? String(prev?.english)
        : null
    row = projectFields(row, retained ? JSON.parse(retained) : undefined)
    const json = JSON.stringify(row)
    const active = Number(!row.expiresAt || row.expiresAt > now)
    if (prev?.payload === json) {
      touch.run(now, active, prev.id)
      continue
    }
    const [urlKey, signature] = identity(row)
    const job =
      prev?.job ??
      similar.get(vertical, urlKey, signature, source.id, source.id, urlKey)?.job ??
      insertJob.run(now).lastInsertRowid
    const id = replace.get(
      job,
      source.id,
      row.externalId,
      urlKey,
      signature,
      json,
      now,
      active,
      vertical,
      row.contact ?? '',
      row.market ?? '',
      row.language ?? '',
      retained,
    )!.id
    deleteCountry.run(id)
    for (const country of row.countries) putCountry.run(id, country)
    index(Number(id), row, retained ? JSON.parse(retained) : undefined)
  }
  // Only an explicit closure can retire a brief missing from a rolling window.
  if (closed?.size) {
    const close = db.prepare('UPDATE listings SET open=0 WHERE source=? AND externalId=?')
    for (const id of closed) close.run(source.id, id)
  }
  if (source.complete)
    db.prepare('UPDATE listings SET open=0 WHERE source=? AND lastSeen<>?').run(source.id, now)
  selectPreferred(db)
}

export function keywordWriter(db: DB) {
  const putKeywords = db.prepare(
    'INSERT OR REPLACE INTO keywords(rowid,title,company,location,tags,metadata,description) VALUES(?,?,?,?,?,?,?)',
  )

  return (
    id: number | string | bigint,
    row: NormalizedJob,
    english?: { title: string; description: string },
  ) => {
    putKeywords.run(
      id,
      english ? row.title + ' ' + english.title : row.title,
      row.company,
      [row.location, ...row.countries, row.market].filter(Boolean).join(' '),
      row.tags.join(' '),
      [row.category, row.employment, row.seniority, row.workplace].join(' '),
      english ? row.description + ' ' + english.description : row.description,
    )
  }
}
