import { open } from './db.ts'
import { sync } from './ingest.ts'
import { sources } from './registry.ts'

const db = open()
try {
  const result = await sync(db, sources)
  console.log(result)
  if (result.failed) process.exitCode = 1
} finally {
  db.close()
}
