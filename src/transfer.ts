import { z } from 'zod'
import { normalizeProvider } from './conversations.ts'
import { groups } from '../shared/filters.ts'
import { emptySearch, stages, type Search } from '../shared/model.ts'
import { contacts, verticals } from '../shared/verticals.ts'

const key = { grid: 'rove-grid', presets: 'rove-presets', thread: 'rove-conversation-v1-' }
const version = 'orbilark-browser-v1'
const values = z.array(z.string().max(120)).max(1024)
const dimensions = values.max(64)
const selections = z.partialRecord(z.enum([...groups, 'country']), values)
const criteria = z
  .strictObject({
    vertical: z.enum(verticals),
    include: selections,
    exclude: selections,
    contact: z.enum(['', ...contacts]),
    direct: z.boolean(),
    language: z.string().regex(/^(?:[a-z]{2,3})?$/),
    market: z.string().max(120),
    q: z.string().max(200),
    country: z.string().max(120),
    worldwide: z.boolean(),
    salary: z.boolean(),
    days: z.int().min(0).max(365),
    page: z.int().min(1).max(100000),
    stage: z.enum(['', ...stages]),
    scope: z.enum(['all', 'saved', 'applications']),
    sort: z.enum(['Newest', 'Relevance', 'Company', 'Updated']),
    workplace: dimensions,
    employment: dimensions,
    seniority: dimensions,
    category: dimensions,
    specialty: dimensions,
    source: values,
  })
  .partial()
  .transform((row): Search => ({ ...emptySearch, ...row }))
const presets = z.array(z.strictObject({ name: z.string().min(1).max(60), criteria }))
const ref = z.strictObject({ id: z.int().positive(), title: z.string(), company: z.string() })
const line = z
  .strictObject({
    role: z.enum(['user', 'assistant', 'error', 'stopped']),
    at: z.int().nonnegative(),
    text: z.string(),
    total: z.int().nonnegative().optional(),
    search: criteria.optional(),
    model: z.string().optional(),
    provider: z.string().min(1).max(100).optional(),
    jobs: z
      .array(
        ref.extend({
          location: z.string(),
          workplace: z.enum(['Remote', 'Hybrid', 'On-site', 'Unspecified']),
          worldwide: z.boolean(),
          sourceName: z.string().optional(),
          reviewLocation: z.boolean().optional(),
          active: z.boolean().optional(),
        }),
      )
      .optional(),
  })
  .transform((entry) => {
    normalizeProvider(entry)
    return entry
  })
const thread = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  name: z.string(),
  updated: z.int().nonnegative(),
  pinned: z.boolean(),
  messages: z.array(line),
  job: ref.optional(),
  draft: z.string(),
})
const file = z.strictObject({
  format: z.literal(version),
  grid: z.boolean().optional(),
  presets,
  threads: z.array(thread),
})
type BrowserFile = z.infer<typeof file>
type Write = { key: string; previous: string | null; next: string }
export type Plan = { writes: Write[]; searches: number; chats: number; layout: boolean; skipped: number }

function read(storage: Storage, name: string) {
  const value = storage.getItem(name)
  return value === null ? undefined : JSON.parse(value)
}

// Never export arbitrary site storage or restore keys supplied by a file.
export function exportBrowser(storage: Storage) {
  const threads = []
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i)
    if (!name?.startsWith(key.thread)) continue
    const saved = read(storage, name)
    if (name !== key.thread + saved?.id) throw Error('Mismatched conversation key')
    threads.push(saved)
  }
  return JSON.stringify(
    file.parse({
      format: version,
      grid: read(storage, key.grid),
      presets: read(storage, key.presets) ?? [],
      threads,
    }),
  )
}

export function previewImport(storage: Storage, text: string): Plan {
  const data: BrowserFile = file.parse(
    JSON.parse(text, (name, value) => {
      if (name === '__proto__' || name === 'constructor' || name === 'prototype')
        throw Error('Unsupported key')
      return value
    }),
  )
  const writes: Write[] = []
  // Keep the original JSON representation of existing presets when merging.
  const stored = storage.getItem(key.presets)
  const current = stored === null ? [] : JSON.parse(stored)
  const names = new Set(presets.parse(current).map((row) => row.name))
  const additions = data.presets.filter((row) => !names.has(row.name))
  if (additions.length) {
    writes.push({ key: key.presets, previous: stored, next: JSON.stringify([...current, ...additions]) })
  }
  const layout = data.grid !== undefined && storage.getItem(key.grid) === null
  if (layout) writes.push({ key: key.grid, previous: null, next: JSON.stringify(data.grid) })
  let chats = 0
  const ids = new Set<string>()
  for (const chat of data.threads) {
    const name = key.thread + chat.id
    if (ids.has(name)) throw Error('Duplicate conversation')
    ids.add(name)
    if (storage.getItem(name) !== null) continue
    writes.push({ key: name, previous: null, next: JSON.stringify(chat) })
    chats++
  }
  const skipped =
    data.presets.length +
    data.threads.length +
    Number(data.grid !== undefined) -
    additions.length -
    chats -
    Number(layout)
  return { writes, searches: additions.length, chats, layout, skipped }
}

export function commitImport(storage: Storage, plan: Plan) {
  const applied: Write[] = []
  try {
    for (const entry of plan.writes) {
      if (storage.getItem(entry.key) !== entry.previous) throw Error('Browser data changed')
      storage.setItem(entry.key, entry.next)
      applied.push(entry)
    }
  } catch (error) {
    // Undo successful writes on quota failures without discarding changes from another tab.
    for (const entry of applied.reverse()) {
      if (storage.getItem(entry.key) !== entry.next) continue
      if (entry.previous === null) storage.removeItem(entry.key)
      else storage.setItem(entry.key, entry.previous)
    }
    throw error
  }
}
