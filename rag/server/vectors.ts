import { embed, modelId, shutdown } from './embeddings.ts'
import { open, transaction, type DB } from './store.ts'

export function coverage(db: DB) {
  const row = db
    .prepare(
      'SELECT count(*) vectorTarget,count(v.piece) vectors FROM pieces p LEFT JOIN vectors v ON v.piece=p.id AND v.model=? WHERE p.input IS NOT NULL',
    )
    .get(modelId)!
  return { vectorTarget: Number(row.vectorTarget), vectors: Number(row.vectors) }
}
export async function fill(db: DB, signal: AbortSignal) {
  const take =
    db.prepare(`SELECT p.id,p.input FROM pieces p LEFT JOIN vectors v ON v.piece=p.id AND v.model=?
  WHERE p.input IS NOT NULL AND v.piece IS NULL ORDER BY p.id DESC LIMIT 8`)
  const add = db.prepare(
    'INSERT OR REPLACE INTO vectors(piece,model,embedding) SELECT id,?,? FROM pieces WHERE id=?',
  )
  while (!signal.aborted) {
    const batch = take.all(modelId)
    if (!batch.length) return
    const vecs = await embed(batch.map((r) => String(r.input)))
    if (signal.aborted) return
    // The job may have expired or the user may have deleted the file during inference.
    transaction(db, () =>
      batch.forEach((r, i) =>
        add.run(
          modelId,
          new Uint8Array(vecs[i].buffer as ArrayBuffer, vecs[i].byteOffset, vecs[i].byteLength),
          r.id,
        ),
      ),
    )
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}
if (import.meta.main) {
  const db = open()
  try {
    await fill(db, new AbortController().signal)
    console.log(coverage(db))
  } finally {
    shutdown()
    db.close()
  }
}
