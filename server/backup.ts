import { backup, DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { dbFile } from './db.ts'

const dir = join(dirname(dbFile), 'backups')
const destination = join(dir, 'rove-' + new Date().toISOString().replaceAll(':', '-') + '.sqlite')
const source = new DatabaseSync(dbFile, { readOnly: true })
mkdirSync(dir, { recursive: true, mode: 0o700 })
try {
  await backup(source, destination)
} finally {
  source.close()
}
const snapshot = new DatabaseSync(destination, { readOnly: true })
if (
  snapshot.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
  snapshot.prepare('PRAGMA foreign_key_check').get()
)
  throw Error('Backup verification failed')
snapshot.close()
console.log('Verified', destination)
