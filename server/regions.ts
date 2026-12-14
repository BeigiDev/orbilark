import { decode } from 'html-entities'
import { compile } from 'html-to-text'
import { isRow, str } from './boards.ts'
import { getJSON } from './http.ts'
import type { RawJob, Source } from './types.ts'

const strip = compile({
  wordwrap: false,
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
  ],
})
const excerpt = (s: unknown) =>
  strip(str(s).slice(0, 32000))
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original]')
    .trim()
    .slice(0, 3000)
const roster = /\b(?:roster|talent pool|open application|volunteer|unpaid|internship)\b/i
const consultancy =
  /\b(?:consultanc(?:y|ies)|consultant(?:e)?|freelanc(?:e|er)|consultor(?:a)?|independent contractor)\b/i

// These public boards contain both staff positions and consulting assignments.
// Apply a fixed age limit when the publisher omits a specific closing date.
function dates(value: unknown, now: number, expiry?: unknown) {
  const posted = Date.parse(str(value))
  const limit = posted + 60 * 86400000
  const expires = expiry ? Math.min(limit, Date.parse(str(expiry))) : limit
  if (posted > 0 && posted <= now && expires > now)
    return { postedAt: new Date(posted).toISOString(), expiresAt: new Date(expires).toISOString() }
}

export function farmConsultancies(body: unknown, now = Date.now()): RawJob[] {
  if (
    !isRow(body) ||
    !Array.isArray(body.jobs) ||
    !body.jobs.some((r) => isRow(r) && r.first_published && r.absolute_url && r.content)
  )
    throw Error('Missing agronomy listings')
  const results: RawJob[] = []
  for (const r of body.jobs) {
    if (!isRow(r)) continue
    const externalId = str(r.id)
    const title = excerpt(r.title)
    const url = str(r.absolute_url)
    const timing = dates(r.first_published, now, r.application_deadline)
    if (
      !timing ||
      !/^\d+$/.test(externalId) ||
      url !== 'https://oneacrefund.org/vacancies/?gh_jid=' + externalId ||
      !consultancy.test(title) ||
      roster.test(title)
    )
      continue
    const description = excerpt(decode(str(r.content)))
    if (!description) continue
    const location = isRow(r.location) ? str(r.location.name) : ''
    const countries = Array.isArray(r.offices)
      ? r.offices
          .filter(isRow)
          .map((o) => str(o.location))
          .filter(Boolean)
      : []
    results.push({
      ...timing,
      externalId,
      title,
      description,
      url,
      contact: 'Form',
      employment: 'Freelance',
      company: 'One Acre Fund',
      location,
      countries,
      market: countries.length === 1 ? countries[0] : undefined,
    })
  }
  return results
}

export function clientConsultancies(body: unknown, now = Date.now()): RawJob[] {
  if (
    !isRow(body) ||
    !str(body.name) ||
    !Array.isArray(body.jobs) ||
    !body.jobs.some((r) => isRow(r) && r.published_on && r.application_url && r.description)
  )
    throw Error('Missing client application listings')
  const results = new Map<string, RawJob>()
  for (const r of body.jobs) {
    if (!isRow(r)) continue
    const externalId = str(r.shortcode)
    const title = excerpt(r.title)
    const url = str(r.url)
    const timing = dates(r.published_on, now)
    if (
      !/^[A-Z0-9]{10}$/.test(externalId) ||
      url !== 'https://apply.workable.com/j/' + externalId ||
      r.application_url !== url + '/apply' ||
      !timing ||
      !consultancy.test(title) ||
      roster.test(title)
    )
      continue
    const description = excerpt(r.description)
    if (!description) continue
    const locations = Array.isArray(r.locations) ? r.locations.filter(isRow) : []
    const countries = locations
      .filter((l) => l.hidden === false)
      .map((l) => str(l.country))
      .filter(Boolean)
    const previous = results.get(externalId)
    const all = [...new Set([...(previous?.countries ?? []), ...countries])]
    results.set(externalId, {
      externalId,
      title,
      description,
      url,
      contact: 'Form',
      employment: 'Freelance',
      company: str(body.name),
      market: all.length === 1 ? all[0] : undefined,
      countries: all,
      location: all.join(', '),
      workplace: r.telecommuting === true ? 'Remote' : undefined,
      ...timing,
    })
  }
  return [...results.values()]
}

export const regions: Source[] = [
  {
    id: 'consultancies-one-acre-fund',
    name: 'One Acre Fund · Consultancies',
    homepage: 'https://oneacrefund.org/vacancies/',
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    fetch: async () =>
      farmConsultancies(
        await getJSON('https://boards-api.greenhouse.io/v1/boards/oneacrefund/jobs?content=true'),
      ),
  },
  {
    id: 'consultancies-evidence-action',
    name: 'Evidence Action · Consultancies',
    homepage: 'https://apply.workable.com/evidence-action/',
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    fetch: async () =>
      clientConsultancies(
        await getJSON('https://apply.workable.com/api/v1/widget/accounts/evidence-action?details=true'),
      ),
  },
]
