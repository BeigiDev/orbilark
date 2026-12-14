import { expire, register, storeRows, transaction, type DB } from './db.ts'
import { normalize } from './normalize.ts'
import type { Source } from './types.ts'

export function recover(db: DB) {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  transaction(db, () => {
    db.prepare(
      `UPDATE sources SET error='Sync interrupted',next=NULL WHERE id IN
      (SELECT source FROM runs WHERE finished IS NULL AND started<?)`,
    ).run(cutoff)
    db.prepare(
      `UPDATE runs SET finished=?,error='Sync interrupted'
      WHERE finished IS NULL AND started<?`,
    ).run(new Date().toISOString(), cutoff)
  })
}

function claim(db: DB, source: Source) {
  const now = new Date()
  const next = new Date(+now + source.intervalHours * 3600000)
  return transaction(db, () => {
    // A competing CLI or server can only claim a given feed once per interval.
    const result = db
      .prepare(
        `UPDATE sources SET lastAttempt=?,next=? WHERE id=? AND
      (next IS NULL OR next<=?) AND NOT EXISTS
      (SELECT 1 FROM runs WHERE source=? AND finished IS NULL)`,
      )
      .run(now.toISOString(), next.toISOString(), source.id, now.toISOString(), source.id)
    if (!result.changes) return null
    return db.prepare('INSERT INTO runs(source,started) VALUES(?,?)').run(source.id, now.toISOString())
      .lastInsertRowid
  })
}

export async function sync(db: DB, sources: Source[]) {
  register(db, sources)
  recover(db)
  expire(db)
  const queue = [...sources]
  let succeeded = 0,
    failed = 0
  async function worker() {
    for (let source = queue.shift(); source; source = queue.shift()) {
      const feed = source
      const run = claim(db, feed)
      if (!run) continue
      try {
        const closed = new Set<string>()
        const raw = await feed.fetch(closed)
        const rows = raw
          .map((row) => normalize(feed.market && !row.market ? { ...row, market: feed.market } : row))
          .filter((row) => row !== null)
        const validEmpty = feed.allowEmpty && !feed.complete && !raw.length
        // Reject malformed snapshots as a whole. Losing even a few rows on a
        // complete board could otherwise close unrelated saved positions.
        if (
          (!rows.length && !validEmpty) ||
          (feed.complete && rows.length !== raw.length) ||
          rows.length < raw.length / 2
        )
          throw Error('Empty or incomplete job data')
        const now = new Date().toISOString()
        transaction(db, () => {
          storeRows(db, feed, rows, now, closed)
          db.prepare('UPDATE sources SET lastSuccess=?,error=NULL WHERE id=?').run(now, feed.id)
          db.prepare('UPDATE runs SET finished=?,received=?,accepted=? WHERE id=?').run(
            now,
            raw.length,
            rows.length,
            run,
          )
        })
        console.log(feed.name, rows.length, 'parsed')
        succeeded++
      } catch (error) {
        const now = new Date().toISOString()
        const reason =
          error instanceof Error &&
          /^(HTTP \d{3}|Empty or incomplete job data|Unexpected non-JSON response|Feed exceeds 24 MiB)$/.test(
            error.message,
          )
            ? error.message
            : 'Could not load or parse response'
        transaction(db, () => {
          db.prepare('UPDATE sources SET error=? WHERE id=?').run(reason, feed.id)
          db.prepare('UPDATE runs SET finished=?,error=? WHERE id=?').run(now, reason, run)
        })
        console.error(feed.name, reason, error instanceof Error ? error.name : '')
        failed++
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return { succeeded, failed }
}
