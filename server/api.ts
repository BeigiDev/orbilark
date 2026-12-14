import { gzipSync } from 'node:zlib'
import { groups } from '../shared/filters.ts'
import { contacts, verticals } from '../shared/verticals.ts'
import express, { type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { getJob, search, status } from './search.ts'
import { stages, emptySearch } from '../shared/model.ts'
import { answer } from './chat.ts'

const values = z.array(z.string().max(120)).max(64)
const selections = z.partialRecord(
  z.enum([...groups, 'country']),
  z.array(z.string().max(120)).max(1024),
)
const query = z
  .object({
    include: selections,
    exclude: selections,
    specialty: values,
    vertical: z.enum(verticals),
    contact: z.enum(['', ...contacts]),
    direct: z.boolean(),
    language: z.union([z.literal(''), z.string().regex(/^[a-z]{2,3}$/)]),
    market: z.string().max(120),
    q: z.string().max(200),
    country: z.string().max(120),
    salary: z.boolean(),
    worldwide: z.boolean(),
    days: z.number().int().min(0).max(365),
    page: z.number().int().positive().max(100000),
    stage: z.enum(['', ...stages]),
    scope: z.enum(['all', 'saved', 'applications']),
    sort: z.enum(['Newest', 'Relevance', 'Company', 'Updated']),
    workplace: values,
    employment: values,
    seniority: values,
    category: values,
    source: z.array(z.string().max(120)).max(1024),
  })
  .partial()
  .strict()
  .transform((input) => ({ ...emptySearch, ...input }))
const patch = z
  .object({
    saved: z.boolean(),
    stage: z.enum(['', ...stages]),
    notes: z.string().max(10000),
  })
  .partial()
  .strict()
  .refine((fields) => Object.keys(fields).length > 0)
const question = z.object({
  message: z.string().trim().min(1).max(1200),
  current: query,
  history: z
    .array(z.strictObject({ role: z.enum(['user', 'assistant']), text: z.string().max(1800) }))
    .max(6)
    .optional(),
  jobId: z.number().int().positive().optional(),
  previousJobIds: z
    .array(z.number().int().positive())
    .max(6)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
})

export function createApp(db: DB, running: () => boolean, refresh: () => boolean, dev = false) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'no-referrer')
    res.set('X-Frame-Options', 'DENY')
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
        !['127.0.0.1', 'localhost', '[::1]', process.env.ALLOWED_HOST, process.env.TAILSCALE_IP]
          .filter(Boolean)
          .includes(req.hostname) ||
        (origin && origin !== 'http://' + req.get('host') && origin !== 'https://' + req.get('host')) ||
        req.get('sec-fetch-site') === 'cross-site'
      ) {
        res.status(403).json({ error: 'Use the dashboard on the configured host.' })
        return
      }
      if (req.method !== 'GET' && !req.is('application/json')) {
        res.status(415).json({ error: 'JSON requests only.' })
        return
      }
      next()
    },
    express.json({ limit: '80kb' }),
  )
  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1 FROM jobs LIMIT 1').get()
    res.json({ ok: true })
  })
  app.get('/api/status', (req, res) => {
    const vertical = z.enum(verticals).default('jobs').parse(req.query.vertical)
    res.json(status(db, running(), vertical))
  })
  app.post('/api/search', (req, res) => {
    const result = search(
      db,
      query.parse(req.body),
      req.query.preview === '1' ? (req.get('X-Preview') ?? '') : undefined,
    )
    const body = {
      ...result,
      jobs: result.jobs.map((job) => ({
        ...job,
        original: job.original
          ? {
              title: job.original.title,
              description: job.original.description.slice(0, 320).toWellFormed(),
            }
          : undefined,
        description: job.vertical === 'freelance' ? job.description.slice(0, 320).toWellFormed() : '',
        notes: '',
      })),
    }
    if (result.preview && req.acceptsEncodings('gzip') === 'gzip') {
      res
        .vary('Accept-Encoding')
        .type('json')
        .set('Content-Encoding', 'gzip')
        .send(gzipSync(JSON.stringify(body), { level: 1 }))
    } else res.json(body)
  })
  app.get('/api/jobs/:id', (req, res) => {
    const job = getJob(db, z.coerce.number().int().positive().parse(req.params.id))
    if (!job) res.status(404).json({ error: 'This job is no longer available.' })
    else res.json(job)
  })
  app.patch('/api/jobs/:id', (req, res) => {
    const id = z.coerce.number().int().positive().parse(req.params.id)
    const fields = patch.parse(req.body)
    const result = db
      .prepare(
        `UPDATE jobs SET saved=coalesce(?,saved),stage=coalesce(?,stage),
       notes=coalesce(?,notes),updated=? WHERE id=?`,
      )
      .run(
        fields.saved === undefined ? null : Number(fields.saved),
        fields.stage ?? null,
        fields.notes ?? null,
        new Date().toISOString(),
        id,
      )
    if (!result.changes) res.status(404).json({ error: 'Job not found.' })
    else res.json(getJob(db, id))
  })
  app.post('/api/chat', async (req, res) => {
    const { message, current, jobId, history, previousJobIds } = question.parse(req.body)
    // The request body is already consumed. A closed response while waiting
    // for the model means the browser has stopped listening.
    const client = new AbortController()
    const disconnect = () => client.abort()
    res.once('close', disconnect)
    try {
      const reply = await answer(db, message, current, jobId, history, client.signal, previousJobIds)
      if (!res.destroyed)
        res.json({
          ...reply,
          jobs: reply.jobs?.map((job) => ({ ...job, original: undefined, description: '', notes: '' })),
        })
    } catch (error) {
      if (!client.signal.aborted) throw error
    } finally {
      res.off('close', disconnect)
    }
  })
  app.post('/api/sync', (_req, res) => {
    res.status(202).json({ started: refresh() })
  })
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route.' })
  })
  const handle: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError || err?.status === 400 || err?.status === 413) {
      res.status(400).json({ error: 'Check the request fields and length.' })
    } else {
      console.error('Request failed', err?.name, err?.code)
      res.status(500).json({ error: 'The request failed. Please try again.' })
    }
  }
  app.use(handle)
  return app
}
