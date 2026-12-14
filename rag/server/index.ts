import { createServer } from 'node:http'
import { fork, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import express from 'express'
import { createApp, type Runtime } from './api.ts'
import { open } from './store.ts'
import { fill } from './vectors.ts'
import { shutdown } from './embeddings.ts'

const dev = process.argv.includes('--dev')
if (!dev && !existsSync('dist/index.html')) throw Error('Run npm run build first')
const db = open()
const ac = new AbortController()
let indexing = false
let sync: ChildProcess | undefined
const runtime: Runtime = {
  syncing: false,
  syncError: null,
  offline: process.env.ATLAS_SEMANTIC === 'false',
  index() {
    if (indexing || ac.signal.aborted || process.env.ATLAS_SEMANTIC === 'false') return
    indexing = true
    fill(db, ac.signal)
      .then(() => {
        runtime.offline = false
      })
      .catch(() => {
        runtime.offline = true
        if (!ac.signal.aborted)
          console.warn('Semantic index unavailable. Check Python and encoder/setup.py.')
      })
      .finally(() => {
        indexing = false
      })
  },
  sync() {
    if (!process.env.ROVE_DB || runtime.syncing || ac.signal.aborted) return
    runtime.syncing = true
    const { PATH, HOME, ROVE_DB, ATLAS_DATA, SYSTEMROOT } = process.env
    sync = fork(new URL('./sync.ts', import.meta.url), [], {
      execArgv: [],
      env: { PATH, HOME, ROVE_DB, ATLAS_DATA, SYSTEMROOT },
    })
    sync.on('error', () => console.error('Could not launch sync'))
    sync.once('close', (code) => {
      runtime.syncing = false
      runtime.syncError = code === 0 ? null : 'Sync failed. Check the path and read access to Orbilark.'
      runtime.index()
    })
  },
}
const app = createApp(db, runtime, dev)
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
          vite.normalizePath(process.cwd()) + '/data/**',
          '**/*.sqlite*',
          '**/.venv/**',
          '**/.git/**',
        ],
      },
    },
    appType: 'spa',
  })
  app.use(devServer.middlewares)
} else app.use(express.static('dist'))
const port = Number(process.env.ATLAS_PORT || 3211)
listener.listen(port, process.env.ATLAS_HOST || '127.0.0.1', () => {
  console.log('Atlas listening on port', port)
  runtime.sync()
  runtime.index()
})
const timer = setInterval(() => {
  runtime.sync()
  runtime.index()
}, 900000)
function stop() {
  ac.abort()
  clearInterval(timer)
  sync?.kill('SIGTERM')
  shutdown()
  void devServer?.close()
  listener.close(() => db.close())
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
