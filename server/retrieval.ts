import { groups, selectGroup, selection, type Choice, type Selections } from '../shared/filters.ts'
import { dimensions, type Job, type Search } from '../shared/model.ts'
import type { DB } from './db.ts'
import { publicListing } from './evidence.ts'
import { getJob, indexSummary, search } from './search.ts'

// No scope, stage, per-job tracker state or raw records in provider inputs.
function publicGroups(filters: Search) {
  return filters.vertical === 'freelance' ? groups : dimensions
}

function publicFilters(filters: Search) {
  const { q, worldwide, salary, days, sort } = filters
  // Only public filter keys may cross this boundary, including in the nested maps.
  const excluded: Selections = {}
  const included: Selections = {}
  const truncated: Choice[] = []
  const active = [...publicGroups(filters), 'country'] as Choice[]
  const values = Object.fromEntries(
    active.map((key) => {
      const current = selection(filters, key)
      if ((current.excluded ?? current.included).length > 32) truncated.push(key)
      if (current.excluded) excluded[key] = current.excluded.slice(0, 32)
      const list = current.included.slice(0, 32)
      if (Array.isArray(filters[key])) return [key, list]
      if (list.length > 1) included[key] = list
      return [key, list.length === 1 ? list[0] : '']
    }),
  )
  return {
    vertical: filters.vertical,
    ...(filters.vertical === 'freelance' && { direct: filters.direct }),
    q,
    worldwide,
    salary,
    days,
    sort,
    ...values,
    include: included,
    exclude: excluded,
    ...(truncated.length && { truncatedGroups: truncated }),
  }
}

function documents(jobs: Job[], question: string) {
  const limit = Math.min(5000, Math.floor(9000 / jobs.length))
  return jobs.map((job, i) => ({ citation: i + 1, ...publicListing(job, question, limit) }))
}

// Re-read the postings before every turn. A removed row must never silently
// change which listing "the second one" refers to.
export function references(
  db: DB,
  message: string,
  current: Search,
  previous: number[],
  selected?: Job,
) {
  const rows = previous.slice(0, 6).map((id) => getJob(db, id))
  const jobs = rows.filter((j): j is Job => !!j)
  if (selected && !jobs.some((j) => j.id === selected.id)) jobs.push(selected)
  const citation = (j?: Job) => j && jobs.findIndex((other) => other.id === j.id) + 1
  return {
    jobs,
    context: {
      activeIndex: indexSummary(db, current.vertical),
      currentFilters: publicFilters(current),
      selectedCitation: citation(selected),
      previousPositions: rows.map((row) => citation(row) ?? null),
      listings: documents(jobs, message),
    },
  }
}

// Keep strong FTS/title matches first while avoiding a page of near-identical
// roles from a single employer. Backfill duplicates if there are few employers.
function sample(jobs: Job[], limit: number) {
  const companies = new Set<string>()
  const distinct: Job[] = []
  const rest: Job[] = []
  for (const job of jobs) {
    const company = job.company.trim().toLowerCase()
    if (companies.has(company)) rest.push(job)
    else distinct.push(job)
    companies.add(company)
  }
  return distinct.concat(rest).slice(0, limit)
}

export function retrieve(db: DB, message: string, filters: Search, limit: number) {
  const result = search(db, filters)
  const jobs = sample(result.jobs, limit)
  // Dashboard facet groups ignore their own filter. Include only selected
  // values when reporting the actual distribution inside the matched set.
  const breakdown = Object.fromEntries(
    publicGroups(filters).map((key) => {
      const { included, excluded } = selection(filters, key)
      const matched = Object.entries(result.facets[key]).filter(([name]) => {
        if (key === 'contact' && filters.direct && name === 'Platform') return false
        return included.length ? included.includes(name) : !excluded?.includes(name)
      })
      return [key, Object.fromEntries(matched)]
    }),
  )
  return {
    jobs,
    total: result.total,
    search: filters,
    context: {
      filters: publicFilters(filters),
      total: result.total,
      breakdown,
      listings: documents(jobs, filters.q + ' ' + message),
    },
  }
}

// A request for direct contact removes the marketplace channel from an
// inherited multi-select while keeping any narrower choices like email.
export function setDirect(filters: Search, direct: boolean) {
  if (direct) {
    const { included } = selection(filters, 'contact')
    if (included.includes('Platform')) {
      Object.assign(
        filters,
        selectGroup(
          filters,
          'contact',
          included.filter((item) => item !== 'Platform'),
        ),
      )
    }
  }
  filters.direct = direct
}
