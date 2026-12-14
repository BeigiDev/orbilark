import { setTimeout as pause } from 'node:timers/promises'
import { XMLParser } from 'fast-xml-parser'
import { getJSON, getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

export type Row = Record<string, unknown>
type Adapter = (row: Row) => RawJob

export const isRow = (value: unknown): value is Row =>
  !!value && typeof value === 'object' && !Array.isArray(value)
export const str = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
export const list = (v: unknown) => (Array.isArray(v) ? v : [v]).map(str).filter(Boolean)

export function salary(min: unknown, max: unknown, currency?: unknown, period?: unknown) {
  const format = (v: unknown) => {
    const n = Number(str(v))
    return n > 0 && Number.isFinite(n) ? n.toLocaleString('en-US') : ''
  }
  const low = format(min)
  const high = format(max)
  if (!low && !high) return ''
  const range =
    low && high ? (low === high ? low : low + '–' + high) : low ? 'From ' + low : 'Up to ' + high
  return [str(currency), range, str(period)].filter(Boolean).join(' ')
}

export function parseRows(rows: unknown, adapt: Adapter) {
  if (!Array.isArray(rows)) throw new Error('Missing board listings')
  let valid = 0
  const unique = new Map<string, RawJob>()
  for (const row of rows) {
    if (!isRow(row)) continue
    const job = adapt(row)
    if (!job.externalId || !job.company || !job.title || !job.url) continue
    valid++
    unique.set(job.externalId, job)
  }
  if (valid < rows.length / 2) throw new Error('Incomplete board listings')
  return [...unique.values()]
}

export function json(url: string, key: 'jobs' | 'data' | null, adapt: Adapter) {
  return async () => {
    const body = await getJSON(url)
    if (!key) return parseRows(body, adapt)
    if (!isRow(body)) throw new Error('Missing board envelope')
    return parseRows(body[key], adapt)
  }
}

export function rss(url: string, adapt: Adapter) {
  return async () => {
    const body = await getText(url)
    if (/<!DOCTYPE|<!ENTITY/i.test(body)) throw new Error('Unexpected XML declaration')
    const parser = new XMLParser({
      parseTagValue: false,
      ignoreAttributes: false,
      isArray: (_, path) => path === 'rss.channel.item',
    })
    return parseRows(parser.parse(body)?.rss?.channel?.item, adapt)
  }
}

export function rssFields(row: Row) {
  const media = row.enclosure ?? row['media:content']
  return {
    externalId: str(row.guid) || str(row.link),
    url: str(row.link),
    description: str(row.description),
    postedAt: str(row.pubDate),
    logo: isRow(media) ? str(media['@_url']) : '',
  }
}

function himalayas(row: Row): RawJob {
  const locations = list(row.locationRestrictions)
  const offsets = list(row.timezoneRestrictions)
  // Even worldwide search results can require a particular subset of UTC offsets.
  // Unrestricted responses currently list all inhabited integer and fractional offsets.
  const allOffsets = [
    -11, -10, -9.5, -9, -8, -7, -6, -5, -4, -3.5, -3, -2, -1, 0, 1, 2, 3, 3.5, 4, 4.5, 5, 5.5, 5.75, 6,
    6.5, 7, 8, 8.75, 9, 9.5, 10, 10.5, 11, 12, 12.75, 13, 14,
  ]
  const limited = offsets.length > 0 && !allOffsets.every((offset) => offsets.includes(String(offset)))
  const zones = limited ? 'UTC offsets ' + offsets.join(', ') : ''
  const location = [...locations, zones].filter(Boolean).join(', ')
  return {
    externalId: str(row.guid),
    url: str(row.applicationLink),
    company: str(row.companyName),
    title: str(row.title),
    description: str(row.description) || str(row.excerpt),
    location: location || (Array.isArray(row.locationRestrictions) ? 'Worldwide' : ''),
    workplace: 'Remote',
    employment: str(row.employmentType),
    category: list(row.parentCategories)[0],
    tags: [...list(row.categories), ...list(row.seniority)],
    salary: salary(row.minSalary, row.maxSalary, row.currency, row.salaryPeriod),
    postedAt: str(row.pubDate),
    expiresAt: str(row.expiryDate),
    logo: str(row.companyLogo),
  }
}

function arbeitnow(row: Row): RawJob {
  return {
    externalId: str(row.slug),
    url: str(row.url),
    company: str(row.company_name),
    title: str(row.title),
    description: str(row.description),
    location: str(row.location),
    workplace: row.remote === true ? 'Remote' : '',
    employment: list(row.job_types).join(', '),
    tags: list(row.tags),
    category: list(row.tags)[0],
    postedAt: str(row.created_at),
  }
}

const fetchAnywhere = rss('https://www.realworkfromanywhere.com/rss.xml', (row) => {
  const company = str(row.author)
  const headline = str(row.title)
  const suffix = ' at ' + company
  const title = headline.endsWith(suffix) ? headline.slice(0, -suffix.length).trim() : headline
  return { ...rssFields(row), company, title, workplace: 'Remote', location: 'Worldwide' }
})

// Rolling windows are intentionally partial. A record falling off page one is not proof of closure.
export const boards: Source[] = [
  {
    id: 'realworkfromanywhere',
    name: 'Real Work From Anywhere',
    homepage: 'https://www.realworkfromanywhere.com/',
    intervalHours: 3,
    async fetch() {
      // This feed can syndicate the same opening under multiple IDs. Require
      // identical body text so distinct vacancies with the same title survive.
      const copies = new Map<string, RawJob>()
      for (const job of await fetchAnywhere()) {
        const key = job.description
          ? JSON.stringify([job.company, job.title, job.description])
          : job.externalId
        const seen = copies.get(key)
        if (!seen || Date.parse(job.postedAt || '') > Date.parse(seen.postedAt || ''))
          copies.set(key, job)
      }
      return [...copies.values()]
    },
  },
  {
    id: 'jobicy',
    name: 'Jobicy',
    homepage: 'https://jobicy.com/',
    intervalHours: 3,
    fetch: json('https://jobicy.com/api/jobs?count=100', 'jobs', (row) => ({
      externalId: str(row.id),
      url: str(row.url),
      company: str(row.companyName),
      title: str(row.jobTitle),
      description: str(row.jobDescription) || str(row.jobExcerpt),
      workplace: 'Remote',
      location: str(row.jobGeo),
      employment: list(row.jobType)[0],
      category: list(row.jobIndustry)[0],
      tags: [...list(row.jobIndustry), ...list(row.jobLevel)],
      salary: salary(row.salaryMin, row.salaryMax, row.salaryCurrency, row.salaryPeriod),
      postedAt: str(row.pubDate),
      expiresAt: str(row.expiryDate),
      logo: str(row.companyLogo),
    })),
  },
  {
    id: 'himalayas',
    name: 'Himalayas',
    homepage: 'https://himalayas.app/',
    intervalHours: 6,
    async fetch() {
      const latest = await json('https://himalayas.app/jobs/api', 'jobs', himalayas)()
      const url = 'https://himalayas.app/jobs/api/search?worldwide=true&sort=recent'
      const global = await json(url, 'jobs', himalayas)()
      const jobs = new Map([...global, ...latest].map((job) => [job.externalId, job]))
      // Search uses numbered pages. Be conservative with the shared public quota.
      // Keep the successful window on a deeper page failure and stop on repeats.
      if (global.length === 20) {
        for (let page = 2; page <= 12; page++) {
          await pause(1100)
          const size = jobs.size
          try {
            const more = await json(url + '&page=' + page, 'jobs', himalayas)()
            for (const job of more) if (!jobs.has(job.externalId)) jobs.set(job.externalId, job)
            if (more.length < 20 || jobs.size === size) break
          } catch {
            break
          }
        }
      }
      return [...jobs.values()]
    },
  },
  {
    id: 'remotive',
    name: 'Remotive',
    homepage: 'https://remotive.com/',
    intervalHours: 8,
    fetch: json('https://remotive.com/api/remote-jobs?limit=100', 'jobs', (row) => ({
      externalId: str(row.id),
      url: str(row.url),
      company: str(row.company_name),
      title: str(row.title),
      description: str(row.description),
      workplace: 'Remote',
      location: str(row.candidate_required_location),
      employment: str(row.job_type).replaceAll('_', ' '),
      category: str(row.category),
      tags: list(row.tags),
      salary: str(row.salary),
      postedAt: str(row.publication_date),
      logo: str(row.company_logo_url) || str(row.company_logo),
    })),
  },
  {
    id: 'remoteok',
    name: 'Remote OK',
    homepage: 'https://remoteok.com/',
    intervalHours: 6,
    fetch: json('https://remoteok.com/api', null, (row) => ({
      externalId: str(row.id),
      url: str(row.url),
      company: str(row.company),
      title: str(row.position),
      description: str(row.description),
      workplace: 'Remote',
      location: str(row.location),
      tags: list(row.tags),
      postedAt: str(row.date),
      salary: salary(row.salary_min, row.salary_max),
      logo: str(row.company_logo),
    })),
  },
  {
    id: 'weworkremotely',
    name: 'We Work Remotely',
    homepage: 'https://weworkremotely.com/',
    intervalHours: 3,
    fetch: rss('https://weworkremotely.com/remote-jobs.rss', (row) => {
      const [company, ...title] = str(row.title).split(':')
      // The region can read "Anywhere in the World" while country limits the candidate.
      const country = str(row.country)
        .replace(/\p{Regional_Indicator}/gu, '')
        .replace(/,\s*(?:and )?\s*/g, ', ')
        .trim()
      return {
        ...rssFields(row),
        company,
        title: title.join(':').trim(),
        workplace: 'Remote',
        location: country || str(row.region),
        category: str(row.category),
        employment: str(row.type),
        tags: str(row.skills).split(',').map(str).filter(Boolean),
        expiresAt: str(row.expires_at),
      }
    }),
  },
  {
    id: 'python',
    name: 'Python.org',
    homepage: 'https://www.python.org/jobs/',
    intervalHours: 6,
    fetch: rss('https://www.python.org/jobs/feed/rss/', (row) => {
      const title = str(row.title).split(', ')
      const company = title.pop() || ''
      const [location, ...body] = str(row.description).split('\n')
      return {
        ...rssFields(row),
        company,
        title: title.join(', '),
        tags: ['Python'],
        location: body.length ? location : '',
        description: body.length ? body.join('\n') : location,
      }
    }),
  },
  {
    id: 'fossjobs',
    name: 'FOSS Jobs',
    homepage: 'https://www.fossjobs.net/',
    intervalHours: 12,
    fetch: rss('https://www.fossjobs.net/rss/all/', (row) => {
      const match = str(row.title).match(/^\[([^\]]+)\]\s*(.+) at (.+)$/)
      const location = str(row.description)
        .match(/Location:<\/strong>\s*([^<]+)/i)?.[1]
        ?.trim()
      return {
        ...rssFields(row),
        company: match?.[3] || '',
        title: match?.[2] || '',
        employment: match?.[1],
        location,
        tags: ['Open source'],
        workplace: location === 'Worldwide' ? 'Remote' : '',
      }
    }),
  },
  {
    id: 'arbeitnow',
    name: 'Arbeitnow',
    homepage: 'https://www.arbeitnow.com/',
    intervalHours: 4,
    fetch: json('https://www.arbeitnow.com/api/job-board-api', 'data', arbeitnow),
  },
  {
    id: 'arbeitnow-uk',
    name: 'Arbeitnow UK',
    homepage: 'https://www.arbeitnow.co.uk/',
    intervalHours: 4,
    fetch: json('https://www.arbeitnow.co.uk/api/job-board-api', 'data', arbeitnow),
  },
]
