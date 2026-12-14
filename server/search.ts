import { randomUUID } from 'node:crypto'
import { groups, previewKey, evaluate, type Preview } from '../shared/filters.ts'
import { specialty } from './specialties.ts'
import type { Vertical } from '../shared/verticals.ts'
import { assistantConfig } from './assistant-config.ts'
import {
  pageSize,
  type Search,
  type Job,
  type Results,
  type Status,
  type Feed,
} from '../shared/model.ts'
import { countryNames } from './normalize.ts'
import type { DB } from './db.ts'
import type { SQLOutputValue } from 'node:sqlite'

const from = ' FROM jobs j JOIN listings l ON j.preferred=l.id '
const active = "(l.open=1 AND (l.expires='' OR l.expires>strftime('%Y-%m-%dT%H:%M:%fZ','now')))"
const cols = `j.id,j.stage,j.notes,j.updated,j.saved,j.firstSeen,l.lastSeen,l.source,l.vertical,
  s.name AS sourceName,l.payload,l.english,l.market,l.language,${active} AS active`

function toJob(row: Record<string, SQLOutputValue>): Job {
  const { payload, english, ...rest } = row
  const listing = JSON.parse(String(payload))
  if (english) {
    listing.original = { title: listing.title, description: listing.description }
    const text = JSON.parse(String(english))
    listing.title = text.title
    listing.description = text.description
  }
  return {
    ...listing,
    specialty: specialty(listing.title),
    ...rest,
    active: !!row.active,
    saved: !!row.saved,
  }
}
export function getJob(db: DB, id: number): Job | undefined {
  const result = db.prepare(`SELECT ${cols}${from}JOIN sources s ON l.source=s.id WHERE j.id=?`).get(id)
  if (result) return toJob(result)
}

function getCoverage(db: DB, vertical: Vertical) {
  let coverage: Status['coverage']
  if (vertical === 'freelance') {
    const rows = db
      .prepare(
        `SELECT l.market,l.language,l.contact,(l.english IS NOT NULL) translated ${from}WHERE l.vertical=? AND ${active}`,
      )
      .all(vertical)
    const markets: Record<string, number> = Object.create(null),
      languages: Record<string, number> = Object.create(null)
    let translated = 0,
      pending = 0,
      direct = 0
    for (const row of rows) {
      const language = String(row.language || 'en')
      const market = String(row.market || '')
      if (market) markets[market] = (markets[market] ?? 0) + 1
      languages[language] = (languages[language] ?? 0) + 1
      if (row.translated) translated++
      else if (language !== 'en') pending++
      if (row.contact !== 'Platform') direct++
    }
    coverage = { markets, languages, translated, pending, direct }
  }
  return coverage
}

// Keep global figures independent of the current view, including its private tracker scope.
export function indexSummary(db: DB, vertical: Vertical = 'jobs') {
  const counts = db
    .prepare(
      `SELECT count(*) total,
    count(*) FILTER(WHERE l.workplace='Remote') remote,
    count(*) FILTER(WHERE l.worldwide=1) worldwide,
    count(*) FILTER(WHERE l.salary<>'') withPay,
    count(*) FILTER(WHERE l.workplace='Hybrid') hybrid,
    count(*) FILTER(WHERE l.workplace='On-site') onSite
    ${from}WHERE l.vertical=? AND ${active}`,
    )
    .get(vertical)!
  const feeds = db
    .prepare('SELECT id,name,lastSuccess FROM sources WHERE enabled=1 AND vertical=? ORDER BY name')
    .all(vertical)
  return {
    vertical,
    ...counts,
    coverage: getCoverage(db, vertical),
    queriedAt: new Date().toISOString(),
    feeds: feeds.map(({ id, name, lastSuccess }) => ({
      key: String(id),
      name: String(name),
      lastSuccess,
    })),
  }
}

export function getCountries(db: DB) {
  return db
    .prepare(
      `SELECT DISTINCT c.country${from}JOIN countries c ON c.listing=l.id
    WHERE ${active} ORDER BY c.country COLLATE NOCASE`,
    )
    .all()
    .map((row) => String(row.country))
}

export function status(db: DB, syncing: boolean, vertical: Vertical = 'jobs'): Status {
  const assistant = assistantConfig()
  const counts = db
    .prepare(
      `SELECT count(*) FILTER(WHERE saved) saved,
    count(*) FILTER(WHERE stage<>'') applications,count(*) FILTER(WHERE ${active}) total ${from}WHERE l.vertical=?`,
    )
    .get(vertical)!
  const byStage = db
    .prepare(`SELECT stage, count(*) n ${from}WHERE stage<>'' AND l.vertical=? GROUP BY stage`)
    .all(vertical)
  const sources = db
    .prepare(
      `WITH visible AS (
      SELECT l.source,count(*) listed,count(*) FILTER(WHERE l.workplace='Remote') remote,sum(l.worldwide) worldwide
      ${from}WHERE l.vertical=? AND ${active} GROUP BY l.source
    )
    SELECT s.id,s.name,s.homepage,s.interval,s.lastAttempt,s.lastSuccess,s.next,s.error,
    coalesce(v.listed,0) listed,coalesce(v.remote,0) remote,coalesce(v.worldwide,0) worldwide,
    (SELECT count(*) FROM listings l WHERE l.source=s.id AND ${active}) count,
    EXISTS(SELECT 1 FROM runs WHERE source=s.id AND finished IS NULL) running
    FROM sources s LEFT JOIN visible v ON v.source=s.id WHERE s.enabled=1 AND s.vertical=? ORDER BY s.name COLLATE NOCASE`,
    )
    .all(vertical, vertical) as unknown as Feed[]
  return {
    vertical,
    coverage: getCoverage(db, vertical),
    saved: Number(counts.saved),
    applications: Number(counts.applications),
    stageCounts: Object.fromEntries(byStage.map((row) => [String(row.stage), Number(row.n)])),
    total: Number(counts.total),
    sources,
    countries: countryNames,
    syncing: syncing || sources.some((s) => s.running),
    ai: !!assistant,
    assistant,
    auto: process.env.AUTO_SYNC !== 'false',
  }
}

type Snapshot = { preview: Preview; ids: number[]; rowIndices: number[]; until: number }
const caches = new WeakMap<DB, { version: string; entries: Map<string, Snapshot> }>()

// One compact entry per combination of public listing attributes. The ordered
// job IDs never leave the server. No descriptions or tracker fields in previews.
function snapshot(db: DB, filters: Search, key: string, now: number): Snapshot {
  const parts: string[] = ['l.vertical=?']
  const args: (string | number)[] = [filters.vertical ?? 'jobs']
  if (filters.scope === 'saved') parts.push('j.saved=1')
  else if (filters.scope === 'applications') parts.push("j.stage<>''")
  else parts.push(active)
  if (filters.stage) {
    parts.push('j.stage=?')
    args.push(filters.stage)
  }
  const worldwide = /\b(?:wfa|wfe|worldwide|work from (?:anywhere|everywhere))\b/gi
  const remote = /\b(?:wfh|work from home|remote)\b/gi
  if (filters.q.match(worldwide)) parts.push('l.worldwide=1')
  if (filters.q.match(remote)) parts.push("l.workplace='Remote'")
  const tokens = filters.q
    .replace(worldwide, ' ')
    .replace(remote, ' ')
    .match(/[\p{L}\p{N}]+[+#]*/gu)
  let base =
    filters.scope === 'all'
      ? ' FROM listings l INDEXED BY browse_newest CROSS JOIN jobs j ON j.preferred=l.id '
      : from
  if (tokens?.length) {
    // CROSS JOIN keeps FTS first. Otherwise SQLite may evaluate MATCH once per listing for sorted facets.
    base = ' FROM keywords CROSS JOIN listings l ON l.id=keywords.rowid JOIN jobs j ON j.preferred=l.id '
    parts.push('keywords MATCH ?')
    args.push(
      tokens
        .slice(0, 20)
        .map((t) => '"' + t + '"*')
        .join(' AND '),
    )
  } else if (filters.q.replace(worldwide, ' ').replace(remote, ' ').trim()) parts.push('0')
  const order = {
    Relevance: tokens?.length
      ? 'bm25(keywords,12,8,3,6,4,1),'
      : "l.worldwide DESC, (l.salary<>'') DESC,",
    Newest: '',
    Company: 'l.company COLLATE NOCASE,',
    Updated: 'j.updated DESC,',
  }[filters.sort]

  const rows = db
    .prepare(
      `SELECT j.id,l.id AS listing,l.workplace,l.employment,l.seniority,l.category,l.source,l.contact,l.market,l.language,
    coalesce(l.english->>'title',l.title) AS heading,l.posted,l.expires,(l.salary<>'') AS paid,l.worldwide
    ${base}WHERE ${parts.join(' AND ')}
    ORDER BY ${order} l.posted DESC,l.id DESC`,
    )
    .iterate(...args)
  const countryByListing = new Map<number, string[]>()
  for (const { listing, country } of db.prepare('SELECT listing,country FROM countries').iterate()) {
    const id = Number(listing)
    const values = countryByListing.get(id) ?? []
    values.push(String(country))
    countryByListing.set(id, values)
  }
  const geographies = new Map<string, number>()
  const preview: Preview = {
    id: randomUUID(),
    key,
    countries: [],
    labels: Object.fromEntries(groups.map((k) => [k, [] as string[]])) as Preview['labels'],
    rows: [],
  }
  const codes = groups.map(() => new Map<string, number>())
  const tuples = new Map<string, number>()
  const result: Snapshot = { preview, ids: [], rowIndices: [], until: now + 5 * 60_000 }
  for (const row of rows) {
    const values = groups.map((field, k) => {
      const name = field === 'specialty' ? specialty(String(row.heading)) : String(row[field])
      let code = codes[k].get(name)
      if (code === undefined) {
        code = preview.labels[field].push(name) - 1
        codes[k].set(name, code)
      }
      return code
    })
    const countries = countryByListing.get(Number(row.listing)) ?? []
    const location = countries.join('|')
    let geo = geographies.get(location)
    if (geo === undefined) {
      geo = preview.countries.push(countries) - 1
      geographies.set(location, geo)
    }
    values.push(Number(row.paid), Number(row.worldwide), geo, Date.parse(String(row.posted)) || 0)
    const tuple = values.join(',')
    let index = tuples.get(tuple)
    if (index === undefined) {
      index = preview.rows.push([...values, 0]) - 1
      tuples.set(tuple, index)
    }
    preview.rows[index][groups.length + 4]++
    result.ids.push(Number(row.id))
    result.rowIndices.push(index)
    if (row.expires && filters.scope === 'all')
      result.until = Math.min(result.until, Date.parse(String(row.expires)))
  }
  return result
}

export function search(db: DB, filters: Search, knownPreview?: string): Results {
  // PRAGMA detects commits on other connections (importer/translation), total_changes
  // tracks edits on this connection. The expiry deadline handles clock-only changes.
  const version =
    db.prepare('PRAGMA data_version').get()!.data_version +
    ':' +
    db.prepare('SELECT total_changes() AS n').get()!.n
  let cache = caches.get(db)
  if (cache?.version !== version) {
    cache = { version, entries: new Map() }
    caches.set(db, cache)
  }
  const key = previewKey(filters),
    now = Date.now()
  let current = cache.entries.get(key)
  if (!current || current.until <= now) {
    current = snapshot(db, filters, key, now)
    if (cache.entries.size >= 8) cache.entries.delete(cache.entries.keys().next().value!)
    cache.entries.set(key, current)
  }
  const { preview, ids, rowIndices } = current
  const mask = new Uint8Array(preview.rows.length)
  const counts = evaluate(preview, filters, mask, now)
  const page: number[] = []
  let skip = pageSize * (filters.page - 1)
  for (let i = 0; i < ids.length && page.length < pageSize; i++) {
    if (mask[rowIndices[i]] && skip-- <= 0) page.push(ids[i])
  }
  const get = db.prepare(`SELECT ${cols}${from}JOIN sources s ON l.source=s.id WHERE j.id=?`)
  const jobs = page.flatMap((id) => {
    const row = get.get(id)
    return row ? [toJob(row)] : []
  })
  return {
    ...counts,
    jobs,
    ...(knownPreview !== undefined && knownPreview !== preview.id && { preview }),
  }
}
