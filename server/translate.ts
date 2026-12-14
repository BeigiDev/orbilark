import { projectFields } from './normalize.ts'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { dbFile, keywordWriter, open, transaction, type DB } from './db.ts'
import type { NormalizedJob } from './types.ts'

const base = dirname(dbFile)
const models = resolve(process.env.TRANSLATION_MODELS || resolve(base, 'translation-models'))
const python =
  process.env.TRANSLATION_PYTHON ||
  resolve(base, 'translation-env', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const script = fileURLToPath(new URL('../translation/translate.py', import.meta.url))
const pending = "vertical='freelance' AND open=1 AND language NOT IN ('','en') AND english IS NULL"
export function configured() {
  return (
    process.env.AUTO_TRANSLATE !== 'false' &&
    existsSync(models) &&
    (!!process.env.TRANSLATION_PYTHON || existsSync(python))
  )
}
type TextPair = [string, string]
type Translator = { run: (input: TextPair[]) => Promise<TextPair[]>; close: () => void }
function local(language: string): Translator | undefined {
  const dir = resolve(models, language)
  if (!/^[a-z]{2}$/.test(language) || !existsSync(resolve(dir, 'model/model.bin'))) return
  const child = spawn(python, ['-I', script, dir], {
    stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      PYTHONIOENCODING: 'utf-8',
      OMP_NUM_THREADS: '4',
      OPENBLAS_NUM_THREADS: '1',
    },
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  child.once('error', () => child.stdout.destroy())
  child.stdin.on('error', () => child.kill())
  return {
    async run(batch) {
      const timeout = setTimeout(() => child.kill('SIGKILL'), 180000)
      try {
        if (child.stdin.destroyed) throw Error('Translation process stopped')
        child.stdin.write(JSON.stringify(batch) + '\n')
        const answer = await lines.next()
        if (answer.done) throw Error('No response')
        const rows = JSON.parse(answer.value)
        if (!Array.isArray(rows) || rows.length !== batch.length) throw Error('Invalid batch')
        return rows
      } finally {
        clearTimeout(timeout)
      }
    },
    close() {
      child.stdin.end()
      child.kill()
    },
  }
}

export async function translatePending(
  db: DB,
  start: (language: string) => Translator | undefined = local,
  only: string[] = [],
) {
  const languages = db
    .prepare(`SELECT language FROM listings WHERE ${pending} GROUP BY language ORDER BY count(*)`)
    .all()
  const select = db.prepare(
    `SELECT id,payload FROM listings WHERE ${pending} AND language=? AND id>? ORDER BY id LIMIT 16`,
  )
  const update = db.prepare(
    `UPDATE listings SET english=?,payload=? WHERE id=? AND payload=? AND ${pending}`,
  )
  const index = keywordWriter(db)
  let translated = 0
  const missing: string[] = [],
    failed: string[] = []
  for (const entry of languages) {
    const lang = String(entry.language)
    if (only.length && !only.includes(lang)) continue
    let worker: Translator | undefined
    try {
      worker = start(lang)
      if (!worker) {
        missing.push(lang)
        continue
      }
      let cursor = 0
      for (;;) {
        const rows = select.all(lang, cursor)
        if (!rows.length) break
        cursor = Number(rows.at(-1)!.id)
        const jobs = rows.map((row) => JSON.parse(String(row.payload)) as NormalizedJob)
        const results = await worker.run(jobs.map((j) => [j.title, j.description]))
        // Briefs may be edited or retired while the CPU is busy. Cache only the exact input.
        transaction(db, () => {
          for (const [i, row] of rows.entries()) {
            const pair = results[i]
            if (
              !Array.isArray(pair) ||
              pair.length !== 2 ||
              pair.some((v) => typeof v !== 'string') ||
              !pair[0].trim() ||
              (jobs[i].description && !pair[1].trim())
            ) {
              if (!failed.includes(lang)) failed.push(lang)
              continue
            }
            const english = { title: pair[0], description: pair[1] }
            const enriched = projectFields(jobs[i], english)
            if (
              update.run(JSON.stringify(english), JSON.stringify(enriched), row.id, row.payload).changes
            ) {
              index(Number(row.id), enriched, english)
              translated++
            }
          }
        })
      }
    } catch {
      failed.push(lang)
    } finally {
      worker?.close()
    }
  }
  return { translated, missing, failed }
}

if (import.meta.main) {
  const db = open()
  try {
    const result = await translatePending(db, local, process.argv.slice(2))
    console.log(result)
    if (result.failed.length || result.missing.length) process.exitCode = 1
  } finally {
    db.close()
  }
}
