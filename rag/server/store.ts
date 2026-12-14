import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type {
  DocumentInfo,
  Chat,
  ChatSummary,
  Message,
  Ask,
  Contact,
  ListingScope,
} from '../shared/model.ts'

export type DB = DatabaseSync
export const dbFile = resolve(process.env.ATLAS_DATA || 'data', 'atlas.sqlite')
export function transaction<T>(db: DB, fn: () => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value = fn()
    db.exec('COMMIT')
    return value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function open(file = dbFile) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  transaction(db, () => {
    const version = Number(db.prepare('PRAGMA user_version').get()!.user_version)
    if (!version) db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
    else if (version !== 1 && version !== 2 && version !== 3)
      throw Error('Unsupported Atlas database version')
    if (version < 2)
      db.exec(`CREATE TABLE countries(country TEXT,doc INTEGER REFERENCES documents ON DELETE CASCADE,PRIMARY KEY(country,doc)) WITHOUT ROWID, STRICT;
 CREATE INDEX country_doc ON countries(doc);
 PRAGMA user_version=2;`)
    // Defaults preserve existing posting IDs, FTS rows, embeddings and chat citations.
    if (version < 3)
      db.exec(`ALTER TABLE documents ADD COLUMN vertical TEXT DEFAULT 'jobs';
 ALTER TABLE documents ADD COLUMN contact TEXT;
 UPDATE documents SET vertical=NULL WHERE kind='document';
 CREATE INDEX listings_by_scope ON documents(kind,vertical,contact);
 PRAGMA user_version=3;`)
  })
  return db
}

// Prefer paragraph/sentence boundaries. The overlap keeps a requirement and
// its qualifier together even when the source has no usable structure.
export function split(text: string, width = 1100, overlap = 160) {
  const parts: string[] = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(text.length, start + width)
    if (end < text.length) {
      const floor = start + Math.floor(width * 0.65)
      const stop = ['\n', '. ', ' ']
        .map((mark) => text.lastIndexOf(mark, end - 2))
        .find((i) => i > floor)
      if (stop) end = stop + 1
    }
    const part = text.slice(start, end).toWellFormed().trim()
    if (part) parts.push(part)
    if (end === text.length) break
    start = Math.max(start + 1, end - overlap)
  }
  return parts
}
export interface Input {
  title: string
  text: string
  source: string
  job?: {
    vertical?: ListingScope
    contact?: Contact
    origin: string
    url: string
    remote: boolean
    worldwide: boolean
    category: string
    company: string
    salary: string
  }
}
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export function writer(db: DB) {
  const find = db.prepare('SELECT id,digest FROM documents WHERE origin=?')
  const upsert =
    db.prepare(`INSERT INTO documents(kind,origin,digest,title,source,url,text,updated,chunks,remote,worldwide,salary,category,company,vertical,contact)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(origin) DO UPDATE SET
 digest=excluded.digest,title=excluded.title,source=excluded.source,url=excluded.url,text=excluded.text,updated=excluded.updated,
 chunks=excluded.chunks,remote=excluded.remote,worldwide=excluded.worldwide,salary=excluded.salary,category=excluded.category,company=excluded.company,vertical=excluded.vertical,contact=excluded.contact RETURNING id`)
  const remove = db.prepare('DELETE FROM pieces WHERE doc=?')
  const insert = db.prepare('INSERT INTO pieces(doc,section,title,body,input) VALUES(?,?,?,?,?)')
  return (item: Input) => {
    const { title, source, job } = item
    const text = item.text.replaceAll('\u0000', '').replace(/\r\n?/g, '\n').trim()
    if (!text || !title.trim()) throw Error('Empty document')
    const digest = hash(JSON.stringify([title, text, source, job]))
    const origin = job?.origin || 'text:' + hash(text)
    const old = find.get(origin)
    if (old && (old.digest === digest || !job)) return Number(old.id)
    const parts = split(text)
    const id = Number(
      upsert.get(
        job ? 'job' : 'document',
        origin,
        digest,
        title,
        source,
        job?.url ?? null,
        text,
        new Date().toISOString(),
        parts.length,
        Number(!!job?.remote),
        Number(!!job?.worldwide),
        job?.salary || '',
        job?.category || '',
        job?.company || '',
        job ? (job.vertical ?? 'jobs') : null,
        job?.contact ?? null,
      )!.id,
    )
    if (old) remove.run(id)
    parts.forEach((body, i) => {
      // Job headers hold the key structured fields. Keep one vector per job
      // while full-text indexing every passage. Personal files use per-passage vectors.
      const input = job && i > 0 ? null : title + '\n' + body.slice(0, job ? 430 : 1050)
      insert.run(id, i + 1, title, body, input)
    })
    return id
  }
}
const fields = 'id,kind,title,source,url,updated,chunks'
export function document(db: DB, id: number) {
  return db.prepare('SELECT ' + fields + ',text FROM documents WHERE id=?').get(id) as unknown as
    (DocumentInfo & { text: string }) | undefined
}
export function documents(db: DB) {
  return db
    .prepare('SELECT ' + fields + " FROM documents WHERE kind='document' ORDER BY updated DESC")
    .all() as unknown as DocumentInfo[]
}
export function chats(db: DB) {
  return db
    .prepare('SELECT * FROM chats ORDER BY pinned DESC,updated DESC')
    .all()
    .map((row) => ({ ...row, pinned: !!row.pinned })) as ChatSummary[]
}
export function chat(db: DB, id: number): Chat | undefined {
  const row = db.prepare('SELECT * FROM chats WHERE id=?').get(id)
  if (!row) return
  const messages = db
    .prepare(
      'SELECT id,role,text,at,scope,localOnly,provider,elapsedMs,sources FROM messages WHERE chat=? ORDER BY id',
    )
    .all(id)
  return {
    ...row,
    pinned: !!row.pinned,
    messages: messages.map((m) => ({
      ...m,
      scope: JSON.parse(String(m.scope)),
      // Preserve text and citations across changes in configured providers.
      provider:
        m.provider && !['Local', 'Ollama', 'Responses API'].includes(String(m.provider))
          ? 'Previous provider'
          : m.provider,
      localOnly: !!m.localOnly,
      sources: m.sources ? JSON.parse(String(m.sources)) : undefined,
    })),
  } as Chat
}
export class Conflict extends Error {}
export function save(
  db: DB,
  ask: Ask,
  expectedLast: number | undefined,
  reply: Pick<Message, 'text' | 'sources' | 'provider' | 'elapsedMs'>,
) {
  const now = new Date().toISOString()
  const id = transaction(db, () => {
    const id =
      ask.chatId ??
      Number(
        db.prepare('INSERT INTO chats(title,updated) VALUES(?,?)').run(ask.message.slice(0, 80), now)
          .lastInsertRowid,
      )
    const last = db.prepare('SELECT id FROM messages WHERE chat=? ORDER BY id DESC LIMIT 1').get(id)
    if (last?.id !== expectedLast) throw new Conflict('Conversation changed')
    if (ask.regenerate)
      db.prepare(
        'DELETE FROM messages WHERE id IN (SELECT id FROM messages WHERE chat=? ORDER BY id DESC LIMIT 2)',
      ).run(id)
    const put = db.prepare(
      'INSERT INTO messages(chat,role,text,at,scope,localOnly,provider,elapsedMs,sources) VALUES(?,?,?,?,?,?,?,?,?)',
    )
    const scope = JSON.stringify(ask.scope)
    // A turn answered locally stays local even if a provider is configured later.
    const localOnly = Number(!!ask.localOnly || reply.provider === 'Local')
    put.run(id, 'user', ask.message, now, scope, localOnly, null, null, null)
    put.run(
      id,
      'assistant',
      reply.text,
      now,
      scope,
      localOnly,
      reply.provider ?? null,
      reply.elapsedMs ?? null,
      JSON.stringify(reply.sources || []),
    )
    db.prepare('UPDATE chats SET updated=? WHERE id=?').run(now, id)
    return id
  })
  return chat(db, id)!
}
