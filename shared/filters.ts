import { dimensions, type Search, type Results } from './model.ts'

export const groups = [...dimensions, 'contact', 'language', 'market'] as const
export type Group = (typeof groups)[number]
export type Choice = Group | 'country'
export type Selections = Partial<Record<Choice, string[]>>
export type Preview = {
  id: string
  key: string
  labels: Record<Group, string[]>
  countries: string[][]
  // Rows have one dictionary index per group, then pay, worldwide, geography,
  // posting time (milliseconds) and multiplicity. There are no IDs or private fields.
  rows: number[][]
}

export function previewKey(f: Search) {
  return JSON.stringify([f.vertical, f.scope, f.stage, f.q, f.sort])
}
export function selection(f: Search, key: Choice) {
  const raw = f[key]
  const included = Array.isArray(raw) ? raw : raw ? [raw] : (f.include?.[key] ?? [])
  return { included, excluded: included.length ? undefined : f.exclude?.[key] }
}

export function selectGroup(f: Search, key: Choice, values: string[], exclude = false): Partial<Search> {
  const included = { ...f.include },
    excluded = { ...f.exclude }
  delete included[key]
  delete excluded[key]
  if (exclude) excluded[key] = values
  const list = dimensions.includes(key as (typeof dimensions)[number])
  if (!list && !exclude && values.length > 1) included[key] = values
  return {
    include: included,
    exclude: excluded,
    [key]: list ? (exclude ? [] : values) : !exclude && values.length === 1 ? values[0] : '',
    ...(key === 'contact' && { direct: false }),
  }
}

// The server and browser apply identical OR-within, AND-between logic. A row failing
// just one dimension still contributes to that dimension's alternative counts.
export function evaluate(p: Preview, f: Search, matched?: Uint8Array, now = Date.now()) {
  const { included, excluded } = selection(f, 'country')
  const country = new Set(
    (included.length ? included : (excluded ?? [])).map((name) => name.toLowerCase()),
  )
  const locations = country.size
    ? p.countries.map((names) => names.some((value) => country.has(value.toLowerCase())))
    : undefined
  const cutoff = now - f.days * 86400000
  const tests = groups.map((key) => {
    const { included, excluded } = selection(f, key)
    const set = new Set(included.length ? included : excluded)
    return p.labels[key].map(
      (label) =>
        (!f.direct || key !== 'contact' || (!!label && label !== 'Platform')) &&
        (included.length ? set.has(label) : !set.has(label)),
    )
  })
  const counts = groups.map((key) => new Uint32Array(p.labels[key].length))
  const size = groups.length
  let total = 0
  next: for (let i = 0; i < p.rows.length; i++) {
    const row = p.rows[i]
    if ((f.salary && !row[size]) || (f.worldwide && !row[size + 1])) continue
    if (f.days && (!row[size + 3] || row[size + 3] < cutoff)) continue
    if (
      locations &&
      (included.length ? !row[size + 1] && !locations[row[size + 2]] : locations[row[size + 2]])
    )
      continue
    let failed = -1
    for (let k = 0; k < size; k++)
      if (!tests[k][row[k]]) {
        if (failed !== -1) continue next
        failed = k
      }
    const n = row[size + 4]
    if (failed === -1) {
      total += n
      if (matched) matched[i] = 1
      for (let k = 0; k < size; k++) counts[k][row[k]] += n
    } else counts[failed][row[failed]] += n
  }
  const facets = Object.fromEntries(
    groups.map((key, k) => [
      key,
      Object.fromEntries(
        p.labels[key].flatMap((label, n) => (counts[k][n] && label ? [[label, counts[k][n]]] : [])),
      ),
    ]),
  ) as Results['facets']
  return { total, facets, contactCounts: facets.contact }
}
