import { workerEnv } from './worker-env.ts'
import { emptySearch } from '../shared/model.ts'
import { search } from './search.ts'
import { configured } from './translate.ts'
import { createServer } from 'node:http'
import { fork, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import express from 'express'
import { open, register, expire } from './db.ts'
import { recover } from './ingest.ts'
import { createApp } from './api.ts'
import { sources } from './registry.ts'

const dev = process.argv.includes('--dev')
if (!dev && !existsSync('dist/index.html')) throw Error('Run npm run build first')
const db = open()
register(db, sources)
recover(db)
expire(db)
let importer: ChildProcess | undefined
let translator: ChildProcess | undefined
function translate() {
  if (
    translator ||
    !configured() ||
    !db
      .prepare(
        "SELECT 1 FROM listings WHERE vertical='freelance' AND open=1 AND language NOT IN ('','en') AND english IS NULL LIMIT 1",
      )
      .get()
  )
    return
  translator = fork(new URL('./translate.ts', import.meta.url), [], {
    execArgv: [],
    env: workerEnv('translation'),
  })
  translator.on('error', () => console.error('Failed to launch translator'))
  translator.once('close', () => {
    translator = undefined
  })
}
const auto = process.env.AUTO_SYNC !== 'false'
function refresh() {
  if (importer) return false
  recover(db)
  if (
    !db
      .prepare('SELECT 1 FROM sources WHERE enabled AND (next IS NULL OR next<=?) LIMIT 1')
      .get(new Date().toISOString())
  )
    return false
  importer = fork(new URL('./sync.ts', import.meta.url), [], {
    execArgv: ['--use-env-proxy'],
    env: workerEnv('import'),
  })
  importer.on('error', () => console.error('Failed to launch importer'))
  importer.once('close', () => {
    importer = undefined
    translate()
  })
  return true
}

const app = createApp(db, () => !!importer, refresh, dev)
const listener = createServer(app)
let devServer: import('vite').ViteDevServer | undefined
if (dev) {
  const vite = await import('vite')
  devServer = await vite.createServer({
    server: {
      middlewareMode: true,
      hmr: { server: listener },
      fs: {
        deny: [
          '.env',
          '.env.*',
          '**/*.{crt,pem}',
          '**/.git/**',
          '**/*.sqlite*',
          '**/output/**',
          '**/backups/**',
          '**/.venv/**',
          vite.normalizePath(process.cwd()) + '/data/**',
          vite.normalizePath(process.cwd()) + '/rag/data/**',
        ],
      },
    },
    appType: 'spa',
  })
  app.use(devServer.middlewares)
} else {
  app.use('/assets', express.static('dist/assets', { immutable: true, maxAge: '1y' }))
  app.use(express.static('dist'))
}
const port = Number(process.env.PORT || 3210)
const host = process.env.HOST || '127.0.0.1'
listener.listen(port, host, () => {
  console.log('Orbilark is listening at http://' + host + ':' + port)
  if (auto) refresh()
  translate()
  // Prime both default projections once instead of charging the first mobile visit.
  if (!dev && !importer) {
    search(db, emptySearch)
    search(db, { ...emptySearch, vertical: 'freelance' })
  }
})
const timer = setInterval(
  () => {
    if (auto) refresh()
    else expire(db)
    translate()
  },
  15 * 60 * 1000,
)
function shutdown() {
  clearInterval(timer)
  void devServer?.close()
  listener.close(() => db.close())
  importer?.kill('SIGTERM')
  translator?.kill('SIGTERM')
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
