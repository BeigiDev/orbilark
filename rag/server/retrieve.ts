import { isListingScope, requestsProjects } from '../shared/model.ts'
import type { Ask, Citation, Message, Scope } from '../shared/model.ts'
import type { DB } from './store.ts'
import countries from 'i18n-iso-countries'
import en from 'i18n-iso-countries/langs/en.json' with { type: 'json' }
import { embed, modelId } from './embeddings.ts'

countries.registerLocale(en)
const countryList = Object.values(countries.getNames('en')).sort((a, b) => b.length - a.length)
function country(message: string) {
  const normalized = ' ' + message.toLowerCase().replace(/[,?!\.]/g, ' ') + ' '
  return countryList.find((c) => normalized.includes(' ' + c.toLowerCase() + ' '))
}
type Row = {
  id: number
  piece: number
  kind: Citation['kind']
  vertical: Citation['vertical']
  contact: Citation['contact']
  title: string
  source: string
  url?: string
  body: string
  section: number
  company: string
  header: string
}
type Candidate = { row: Row; lex?: number; dense?: number; similarity?: number }
const select = `SELECT d.id,d.title,d.kind,d.vertical,d.contact,d.source,d.url,d.company,p.id piece,p.section,p.body,
CASE WHEN d.kind='job' THEN substr(d.text,1,instr(d.text,char(10))-1) ELSE '' END header FROM pieces p JOIN documents d ON d.id=p.doc `
function cite(row: Row, method: Citation['method']): Citation {
  const { id, title, source, url, kind, section } = row
  const prefix = section !== 1 && row.header ? row.header + '\n…\n' : ''
  return {
    id,
    title,
    source,
    url: url || undefined,
    kind,
    ...(row.vertical && { vertical: row.vertical }),
    ...(row.contact && { contact: row.contact }),
    section,
    passage: prefix + row.body,
    method,
  }
}
function restrict(scope: Scope, message: string) {
  const where: string[] = []
  const values: (number | string)[] = []
  if (typeof scope === 'number') {
    where.push("d.kind='document' AND d.id=?")
    values.push(scope)
  } else if (isListingScope(scope)) {
    where.push("d.kind='job' AND d.vertical=?")
    values.push(scope)
  } else if (scope === 'documents') where.push("d.kind='document'")
  if (scope === 'freelance') {
    const channels = [
      [/\b(?:platform|marketplace)\b/i, 'Platform'],
      [/\be-?mail\b/i, 'Email'],
      [/\b(?:direct messages?|dms?|private messages?)\b/i, 'Message'],
      [/\b(?:public repl(?:y|ies)|forum repl(?:y|ies)|reply in (?:a |the )?thread)\b/i, 'Reply'],
      [/\b(?:client |submission )?forms?\b/i, 'Form'],
    ] as const
    const contacts = channels.filter(([pattern]) => pattern.test(message)).map(([, label]) => label)
    if (/\bdirect (?:contact|only|outreach)\b/i.test(message)) where.push("d.contact<>'Platform'")
    if (contacts.length) {
      where.push('d.contact IN (' + contacts.map(() => '?').join(',') + ')')
      values.push(...contacts)
    }
  }
  if (isListingScope(scope) || scope === 'all') {
    const jobs: string[] = []
    const name = country(message)
    if (name) {
      jobs.push('(d.worldwide=1 OR d.id IN (SELECT doc FROM countries WHERE country=?))')
      values.push(name)
    }
    const category = /\b(?:engineering|software engineers?)\b/i.test(message)
      ? 'Engineering'
      : /\b(?:product |ux |ui )?design(?:ers?)?\b/i.test(message)
        ? 'Design'
        : ''
    if (category) {
      jobs.push('d.category=?')
      values.push(category)
    }
    if (/\b(worldwide|wfa|wfe|work from anywhere|anywhere in the world)\b/i.test(message))
      jobs.push('d.worldwide=1')
    else if (/\b(remote|wfh|work from home)\b/i.test(message)) jobs.push('d.remote=1')
    if (
      /\b(?:with(?: listed| disclosed)?|disclos\w*|list\w*|publish\w*|show\w*) (?:a |their )?(?:pay|salar(?:y|ies)|compensation|budgets?)\b/i.test(
        message,
      )
    )
      jobs.push("d.salary<>''")
    if (jobs.length) where.push("(d.kind='document' OR (" + jobs.join(' AND ') + '))')
  }
  return { sql: where.join(' AND ') || '1', values }
}

const stop = new Set(
  'a am an are as at be about across actually also and answer any all based best by can candidates compare could describe did do does document documents explain find first five for four from get give have has help how i if in include into is it job jobs like list listings looking many me my of on one openings or our please positions recommend requirements role roles search second show summarize summary tell that the their them these they third this three to top two us what when where which who with work would you your'.split(
    ' ',
  ),
)
export function tokens(q: string) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+[+#]*/gu) ?? []
  return [...new Set(words.filter((w) => w.length > 1 && w.length <= 60 && !stop.has(w)))].slice(0, 20)
}
function termQuery(words: string[], op = ' OR ') {
  return words.map((w) => '"' + w + '"*').join(op)
}
const cosine = (a: Float32Array, b: Uint8Array) => {
  if (b.byteLength !== a.byteLength) return 0
  const v =
    b.byteOffset % 4 === 0
      ? new Float32Array(b.buffer, b.byteOffset, a.length)
      : new Float32Array(b.slice().buffer)
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * v[i]
  return sum
}

export function overview(db: DB, scope: Scope) {
  const { sql, values } = restrict(scope, '')
  const stats = db
    .prepare(
      `SELECT count(*) items,count(*) FILTER(WHERE vertical='jobs') jobs,count(*) FILTER(WHERE vertical='freelance') freelance,count(*) FILTER(WHERE kind='document') documents,
 count(*) FILTER(WHERE remote) remote,count(*) FILTER(WHERE worldwide) worldwide,count(*) FILTER(WHERE salary<>'') withPay
 FROM documents d WHERE ${sql}`,
    )
    .get(...values)!
  const categories = db
    .prepare(
      `SELECT category,count(*) total,sum(worldwide) worldwide,sum(remote) remote FROM documents d WHERE ${sql} AND kind='job' GROUP BY category ORDER BY total DESC`,
    )
    .all(...values)
  return { stats, categories }
}

function references(db: DB, ask: Ask, messages: Message[]) {
  const prev = messages.findLast(
    (m) => m.role === 'assistant' && m.sources?.length && m.scope === ask.scope,
  )
  if (
    !prev?.sources ||
    !/(?:\[[1-9]\]|\b(?:those|them|these|that (?:one|role|job|document)|which one|the (?:first|second|third|last|above)|compare (?:both|all)|of the (?:above|two|three))\b)/i.test(
      ask.message,
    )
  )
    return
  const { sql, values } = restrict(ask.scope, '')
  const get = db.prepare(select + ' WHERE ' + sql + ' AND d.id=? AND p.section=?')
  const out: Citation[] = []
  for (const source of prev.sources) {
    const row = get.get(...values, source.id, source.section) as Row | undefined
    if (!row || row.title !== source.title) return [] // never shift an ordinal after deletion
    out.push(cite(row, 'reference'))
  }
  return out
}

export async function retrieve(
  db: DB,
  ask: Ask,
  messages: Message[] = [],
  signal?: AbortSignal,
): Promise<Citation[]> {
  const refs = references(db, ask, messages)
  if (refs) return refs
  const { message } = ask
  const scope = ask.scope === 'all' && requestsProjects(message) ? 'freelance' : ask.scope
  const { sql, values } = restrict(scope, message)
  let words = tokens(message)
  if (isListingScope(scope)) {
    const structural =
      /^(?:remote|worldwide|anywhere|wfh|wfe|wfa|opportunities|listed|disclosed|mention|mentions|require|requires|experience|skills|pay|salary|salaries|paid|hiring|candidates|available|most|much|anywhere|offer|offers|best|suitable|explain|each)$/
    if (scope === 'freelance')
      words = words.filter(
        (w) =>
          !/^(?:freelanc\w*|gigs?|projects?|briefs?|clients?|accepting|contact|platform|marketplace|proposals?|via|e?mail|direct(?:ly)?|messages?|dms?|private|public|forum|thread|repl(?:y|ies)|forms?|submission|budgets?|channels?)$/.test(
            w,
          ),
      )
    words = words
      .filter((w) => !structural.test(w))
      .map((w) =>
        w
          .replace(/^(engineer|developer|designer|manager|analyst|specialist|writer)s?$/, '$1')
          .replace(/^engineering$/, 'engineer'),
      )
  }
  const semantic =
    process.env.ATLAS_SEMANTIC !== 'false' &&
    db.prepare('SELECT 1 FROM vectors WHERE model=? LIMIT 1').get(modelId)
  const query = semantic
    ? await embed([message])
        .then((rows) => rows[0])
        .catch(() => undefined)
    : undefined
  signal?.throwIfAborted()
  const candidates = new Map<number, Candidate>()
  const key = (r: Row) => (r.kind === 'job' ? -r.id : r.piece)
  if (words.length) {
    const fulltext = db.prepare(
      select +
        'JOIN terms ON terms.rowid=p.id WHERE ' +
        sql +
        ' AND terms MATCH ? ORDER BY bm25(terms,7,1) LIMIT 120',
    )
    const add = (q: string) => {
      const rows = fulltext.all(...values, q) as unknown as Row[]
      for (const row of rows)
        if (!candidates.has(key(row))) candidates.set(key(row), { row, lex: candidates.size })
    }
    add(termQuery(words, ' AND '))
    if (words.length > 1 && candidates.size < 15) add(termQuery(words))
  }
  if (query) {
    const dense: Array<[number, number]> = []
    const vectors = db.prepare(
      'SELECT v.piece,v.embedding FROM vectors v JOIN pieces p ON p.id=v.piece JOIN documents d ON d.id=p.doc WHERE v.model=? AND ' +
        sql,
    )
    for (const v of vectors.iterate(modelId, ...values)) {
      const score = cosine(query, v.embedding as Uint8Array)
      if (score >= (isListingScope(scope) ? 0.26 : 0.21)) dense.push([Number(v.piece), score])
    }
    const get = db.prepare(select + 'WHERE p.id=?')
    dense
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60)
      .forEach(([piece, similarity], rank) => {
        const row = get.get(piece) as Row
        const id = key(row)
        candidates.set(id, {
          ...candidates.get(id),
          row: candidates.get(id)?.row ?? row,
          dense: rank,
          similarity,
        })
      })
  }
  if (!words.length || (!isListingScope(scope) && /summari[sz]|overview|main points/i.test(message))) {
    const rows = db
      .prepare(select + 'WHERE ' + sql + ' ORDER BY p.section,d.id DESC LIMIT 25')
      .all(...values) as unknown as Row[]
    rows.forEach((row, i) => {
      if (!candidates.has(key(row))) candidates.set(key(row), { row, lex: i })
    })
  }
  // Weighted reciprocal rank fusion. Keep high-coverage exact names and skills
  // competitive when generic description text is also semantically similar.
  const rank = (c: Candidate) => {
    const title = c.row.title.toLowerCase()
    const raw = (title + ' ' + c.row.header + ' ' + c.row.body).toLowerCase()
    const boost =
      words.reduce((s, w) => s + (title.includes(w) ? 1 : raw.includes(w) ? 0.35 : 0), 0) /
      Math.max(words.length, 1)
    return (
      (c.lex === undefined ? 0 : 1 / (20 + c.lex)) +
      (c.dense === undefined ? 0 : 1 / (20 + c.dense)) +
      (c.similarity ?? 0) * 0.023 +
      boost * 0.115
    )
  }
  const sorted = [...candidates.values()]
    .map((c) => ({ ...c, score: rank(c) }))
    .sort((a, b) => b.score - a.score)
  const limit = ask.limit ?? 6
  const picked: Citation[] = []
  const repeats: Citation[] = []
  const seen = new Set<string>()
  for (const c of sorted) {
    const { row } = c
    const group = row.kind === 'job' ? row.company.toLowerCase() : 'file' + row.id
    const hit = cite(
      row,
      c.lex === undefined ? 'semantic' : c.dense === undefined ? 'keyword' : 'hybrid',
    )
    if (seen.has(group)) repeats.push(hit)
    else {
      seen.add(group)
      picked.push(hit)
    }
    if (picked.length === limit) break
  }
  return picked.concat(repeats).slice(0, limit)
}
