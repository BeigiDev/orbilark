import { contactLabels, type Contact } from '../shared/model.ts'
import { DatabaseSync } from 'node:sqlite'
import { open, transaction, writer, type DB } from './store.ts'

// Only the selected public posting is readable by this connector. Never select
// tracker columns or copy the raw payload into Atlas.
export function refresh(db: DB, file: string) {
  const upstream = new DatabaseSync(file, { readOnly: true })
  try {
    const columns = upstream.prepare('PRAGMA table_info(listings)').all()
    const hasVertical = columns.some((col) => col.name === 'vertical')
    const localized = columns.some((col) => col.name === 'english')
    const query =
      upstream.prepare(`SELECT j.id,l.payload,s.name,${localized ? 'l.english,l.market,l.language,' : ''}${hasVertical ? 'l.vertical' : "'jobs'"} vertical
 FROM jobs j JOIN listings l ON j.preferred=l.id JOIN sources s ON l.source=s.id
 WHERE s.enabled=1 AND l.open=1 AND (l.expires='' OR l.expires>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`)
    return transaction(db, () => {
      const stale = new Map(
        db
          .prepare("SELECT id,origin FROM documents WHERE kind='job'")
          .all()
          .map((r) => [String(r.origin), Number(r.id)]),
      )
      const write = writer(db)
      const clear = db.prepare('DELETE FROM countries WHERE doc=?')
      const putCountry = db.prepare('INSERT OR IGNORE INTO countries(country,doc) VALUES(?,?)')
      let count = 0
      for (const row of query.iterate()) {
        const job = JSON.parse(String(row.payload))
        if (row.vertical !== 'jobs' && row.vertical !== 'freelance') continue
        const project = row.vertical === 'freelance'
        const contact =
          project && typeof job.contact === 'string' && Object.hasOwn(contactLabels, job.contact)
            ? (job.contact as Contact)
            : undefined
        if (project && !contact) continue
        if (row.english) {
          const en = JSON.parse(String(row.english))
          job.description = en.description + '\n\nOriginal brief\n' + job.title + '\n' + job.description
          job.title = en.title
        }
        const origin = 'rove:' + row.id
        const url = new URL(job.url)
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue
        const header = [
          row.market && 'Project market ' + row.market,
          row.english && 'Machine translated from ' + row.language,
          contact && 'Contact via ' + contactLabels[contact],
          job.workplace,
          job.worldwide && !job.reviewLocation ? 'Worldwide' : job.location,
          job.category,
          job.seniority,
          job.employment,
          job.salary,
          job.tags.join(', '),
          job.postedAt?.slice(0, 10),
        ]
          .filter(Boolean)
          .join(' · ')
        const id = write({
          title: job.title + ' at ' + job.company,
          source: String(row.name),
          text: header + '\n\n' + job.description,
          job: {
            ...(contact && { vertical: 'freelance', contact }),
            origin,
            url: url.href,
            remote: job.workplace === 'Remote',
            worldwide: job.worldwide,
            category: job.category,
            company: job.company,
            salary: job.salary,
          },
        })
        clear.run(id)
        for (const name of job.countries || []) putCountry.run(name, id)
        stale.delete(origin)
        count++
      }
      const remove = db.prepare('DELETE FROM documents WHERE id=?')
      for (const id of stale.values()) remove.run(id)
      db.prepare("INSERT OR REPLACE INTO state(key,value) VALUES('syncedAt',?)").run(
        new Date().toISOString(),
      )
      return count
    })
  } finally {
    upstream.close()
  }
}

if (import.meta.main) {
  const db = open()
  try {
    console.log('Indexed listings', refresh(db, process.env.ROVE_DB!))
  } catch {
    console.error('Cannot refresh the Orbilark snapshot. Check ROVE_DB and its schema.')
    process.exitCode = 1
  } finally {
    db.close()
  }
}
