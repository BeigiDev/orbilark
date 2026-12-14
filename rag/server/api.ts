import express, { type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import { answer, provider } from './answer.ts'
import { extract, maxFileBytes, maxTextLength } from './extract.ts'
import {
  chat,
  chats,
  Conflict,
  document,
  documents,
  save,
  transaction,
  writer,
  type DB,
} from './store.ts'
import { coverage } from './vectors.ts'
import { modelId } from './embeddings.ts'
import { retrieve } from './retrieve.ts'
import type { Status } from '../shared/model.ts'

const key = z.number().int().positive()
const parseId = (id: unknown) => z.coerce.number().int().positive().parse(id)
const title = z.string().trim().min(1).max(150)
const query = z.strictObject({
  message: z.string().trim().min(1).max(4000),
  scope: z.union([key, z.enum(['all', 'jobs', 'freelance', 'documents'])]),
  limit: z.number().int().min(1).max(10).optional(),
})
const question = query.extend({
  chatId: key.optional(),
  localOnly: z.boolean().optional(),
  regenerate: z.boolean().optional(),
})
export interface Runtime {
  syncing: boolean
  syncError: string | null
  offline: boolean
  sync: () => void
  index: () => void
}
export function createApp(db: DB, runtime: Runtime, dev = false) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    if (
      !['127.0.0.1', 'localhost', '[::1]', process.env.TAILSCALE_IP, process.env.ATLAS_HOSTNAME]
        .filter(Boolean)
        .includes(req.hostname)
    ) {
      res.status(403).json({ error: 'Use the configured host.' })
      return
    }
    res.set({
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    })
    if (!dev)
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      )
    next()
  })
  app.use(
    '/api',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      const origin = req.get('origin')
      if (
        (origin && !['http://' + req.get('host'), 'https://' + req.get('host')].includes(origin)) ||
        req.get('sec-fetch-site') === 'cross-site'
      ) {
        res.status(403).json({ error: 'Use the Atlas dashboard.' })
        return
      }
      if (
        req.method !== 'GET' &&
        !req.is(req.path === '/upload' ? 'application/octet-stream' : 'application/json')
      ) {
        res.status(415).json({ error: 'Check the request content type.' })
        return
      }
      next()
    },
    express.json({ limit: '3mb' }),
  )
  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1 FROM documents LIMIT 1').get()
    res.json({ ok: true })
  })
  app.get('/api/status', (_req, res) => {
    const { vectorTarget, vectors } = coverage(db)
    const data = db
      .prepare(
        "SELECT count(*) FILTER(WHERE vertical='jobs') jobs,count(*) FILTER(WHERE vertical='freelance') freelance,count(*) FILTER(WHERE kind='document') docs,coalesce(sum(chunks),0) chunks FROM documents",
      )
      .get()!
    const sync = db.prepare("SELECT value FROM state WHERE key='syncedAt'").get()
    const status: Status = {
      ...provider(),
      jobs: Number(data.jobs),
      freelance: Number(data.freelance),
      documents: Number(data.docs),
      chunks: Number(data.chunks),
      vectors,
      vectorTarget,
      encoder: modelId,
      semantic: runtime.offline ? 'offline' : vectors < vectorTarget ? 'indexing' : 'ready',
      syncEnabled: !!process.env.ROVE_DB,
      syncing: runtime.syncing,
      syncedAt: sync ? String(sync.value) : null,
      syncError: runtime.syncError,
    }
    res.json(status)
  })
  app.post('/api/sync', (_req, res) => {
    if (!process.env.ROVE_DB) {
      res.status(409).json({ error: 'Set ROVE_DB to connect a job database.' })
      return
    }
    runtime.sync()
    res.status(202).json({ ok: true })
  })
  const insert = writer(db)
  const add = (name: string, text: string, source: string) => {
    const id = transaction(db, () => insert({ title: name, text, source }))
    runtime.index()
    const { text: _, ...info } = document(db, id)!
    return info
  }
  app.get('/api/documents', (_req, res) => {
    res.json(documents(db))
  })
  app.get('/api/documents/:id', (req, res) => {
    const item = document(db, parseId(req.params.id))
    if (!item) {
      res.status(404).json({ error: 'Document no longer available.' })
      return
    }
    res.json(item)
  })
  app.post('/api/documents', (req, res) => {
    const data = z
      .strictObject({
        title,
        text: z
          .string()
          .max(maxTextLength)
          .transform((s) => s.replaceAll('\u0000', '').trim())
          .pipe(z.string().min(1)),
      })
      .parse(req.body)
    res.status(201).json(add(data.title, data.text, 'Pasted text'))
  })
  app.post(
    '/api/upload',
    express.raw({ type: 'application/octet-stream', limit: maxFileBytes }),
    async (req, res) => {
      const name = title.parse(req.query.name)
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Select a file.' })
        return
      }
      let text: string
      try {
        text = await extract(name, req.body)
      } catch (e) {
        res.status(400).json({ error: e instanceof Error ? e.message : 'Could not import file.' })
        return
      }
      res.status(201).json(add(name, text, name.split('.').at(-1)!.toUpperCase()))
    },
  )
  app.delete('/api/documents/:id', (req, res) => {
    const gone = db
      .prepare("DELETE FROM documents WHERE id=? AND kind='document'")
      .run(parseId(req.params.id))
    if (!gone.changes) {
      res.status(404).json({ error: 'Document no longer available.' })
      return
    }
    res.json({ ok: true })
  })
  app.get('/api/chats', (_req, res) => {
    res.json(chats(db))
  })
  app.get('/api/chats/:id', (req, res) => {
    const item = chat(db, parseId(req.params.id))
    if (!item) {
      res.status(404).json({ error: 'Conversation no longer available.' })
      return
    }
    res.json(item)
  })
  app.patch('/api/chats/:id', (req, res) => {
    const id = parseId(req.params.id)
    const patch = z
      .strictObject({ title: title.optional(), pinned: z.boolean().optional() })
      .parse(req.body)
    const result = db
      .prepare('UPDATE chats SET title=coalesce(?,title), pinned=coalesce(?,pinned) WHERE id=?')
      .run(patch.title ?? null, patch.pinned === undefined ? null : Number(patch.pinned), id)
    if (!result.changes) {
      res.status(404).json({ error: 'Conversation no longer available.' })
      return
    }
    res.json(chats(db).find((c) => c.id === id))
  })
  app.delete('/api/chats/:id', (req, res) => {
    db.prepare('DELETE FROM chats WHERE id=?').run(parseId(req.params.id))
    res.json({ ok: true })
  })
  app.post('/api/search', async (req, res) => {
    const ask = query.parse(req.body)
    res.json({ sources: await retrieve(db, ask) })
  })
  let busy = 0
  app.post('/api/chat', async (req, res) => {
    const ask = question.parse(req.body)
    if (busy >= 4) {
      res.status(429).json({ error: 'Several answers are in progress. Try again shortly.' })
      return
    }
    const thread = ask.chatId ? chat(db, ask.chatId) : undefined
    if (ask.chatId && !thread) {
      res.status(404).json({ error: 'Chat no longer available.' })
      return
    }
    const history = thread?.messages ?? []
    if (ask.regenerate && history.at(-2)?.text !== ask.message) {
      res.status(409).json({ error: 'This chat has changed. Reopen it before retrying.' })
      return
    }
    if (typeof ask.scope === 'number' && document(db, ask.scope)?.kind !== 'document') {
      res.status(404).json({ error: 'Choose an available document.' })
      return
    }
    // The API also defaults to local-only when private documents are in scope.
    ask.localOnly ??= ask.scope !== 'jobs' && ask.scope !== 'freelance'
    const ac = new AbortController()
    const stop = () => ac.abort()
    busy++
    res.once('close', stop)
    try {
      const result = await answer(db, ask, ask.regenerate ? history.slice(0, -2) : history, ac.signal)
      if (!ac.signal.aborted && !res.destroyed) res.json(save(db, ask, history.at(-1)?.id, result))
    } catch (e) {
      if (!ac.signal.aborted) throw e
    } finally {
      busy--
      res.off('close', stop)
    }
  })
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown route.' })
  })
  const handler: ErrorRequestHandler = (e, _req, res, _next) => {
    if (e instanceof z.ZodError || e.status === 400 || e.status === 413)
      res.status(400).json({ error: 'Check the fields and size. Files must be 8 MB or smaller.' })
    else if (e instanceof Conflict)
      res.status(409).json({ error: 'Conversation changed on another device. Reopen it to continue.' })
    else {
      console.error('Atlas request failed', e.name, e.code)
      res.status(500).json({ error: 'Request failed. Please try again.' })
    }
  }
  app.use(handler)
  return app
}
