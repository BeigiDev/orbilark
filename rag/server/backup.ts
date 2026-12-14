import { backup, DatabaseSync } from 'node:sqlite'
import { join, dirname } from 'node:path'
import { mkdirSync } from 'node:fs'
import { dbFile } from './store.ts'

const folder = join(dirname(dbFile), 'backups')
const file = join(folder, 'atlas-' + Date.now() + '.sqlite')
mkdirSync(folder, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(dbFile, { readOnly: true })
try {
  await backup(db, file)
} finally {
  db.close()
}
const check = new DatabaseSync(file, { readOnly: true })
try {
  if (
    check.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
    check.prepare('PRAGMA foreign_key_check').get()
  )
    throw Error('Invalid snapshot')
  console.log('Verified', file)
} finally {
  check.close()
}
