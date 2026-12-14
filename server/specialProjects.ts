import { setTimeout as pause } from 'node:timers/promises'
import { XMLParser } from 'fast-xml-parser'
import { decode } from 'html-entities'
import { isRow, list, str, type Row } from './boards.ts'
import { getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const day = 86_400_000
const writing = 'https://problogger.com/jobs/'
const games = 'https://www.workwithindies.com/'
const clean = (value: unknown) =>
  decode(
    str(value)
      .slice(0, 8000)
      .replace(/<[^<>]{0,2048}>/g, ' '),
  )
    .replace(/https?:\/\/\S+/gi, '[see post]')
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original]')
    .replace(/\+?\d(?:[ ().-]*\d){8,}/g, '[number in original]')
    .replace(/\s+/g, ' ')
    .trim()

async function items(url: string) {
  const xml = await getText(url)
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Unexpected XML declaration')
  const rows: unknown = new XMLParser({
    parseTagValue: false,
    isArray: (_, path) => path === 'rss.channel.item',
  }).parse(xml)?.rss?.channel?.item
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.filter(
      (r) => isRow(r) && str(r.title) && str(r.link) && Number.isFinite(Date.parse(str(r.pubDate))),
    ).length <
      rows.length / 2
  )
    throw Error('Missing specialist listings')
  return rows.filter(isRow)
}

function brief(row: Row, pattern: RegExp, now: number) {
  const url = str(row.link)
  const externalId = url.match(pattern)?.[1]
  const posted = Date.parse(str(row.pubDate))
  const title = clean(row.title)
  const description = clean(row.description)
  if (
    !externalId ||
    !description ||
    !title ||
    !Number.isFinite(posted) ||
    posted > now ||
    posted + 30 * day <= now ||
    /\b(?:unpaid|volunteer|rev(?:enue)?[ -]share only|closed for applications|position filled)\b/i.test(
      title + ' ' + description,
    )
  )
    return
  return {
    url,
    externalId,
    title,
    description,
    language: 'en',
    employment: 'Freelance',
    postedAt: new Date(posted).toISOString(),
    expiresAt: new Date(posted + 30 * day).toISOString(),
  }
}

// Use only the application button. Every page includes the board's unrelated
// footer email. Do not fetch any off-site destination or store form tokens.
export function indieChannel(html: string) {
  const button = html.match(/<a\b[^>]{0,1200}\sid="apply-bottom"[^>]{0,1200}>/i)?.[0]
  const href = button?.match(/\shref="([^"]+)"/i)?.[1] ?? ''
  if (/^mailto:[^\s@?]+@[^\s@?]+\.[a-z]+(?:\?|$)/i.test(href)) return 'Email'
  if (
    /^https:\/\/(?:forms\.gle|docs\.google\.com\/forms|(?:[\w-]+\.)?typeform\.com|tally\.so\/r|forms\.office\.com)\/[^\s]+$/i.test(
      href,
    )
  )
    return 'Form'
}

export const specialProjects: Source[] = [
  {
    id: 'problogger',
    name: 'ProBlogger · Freelance writing',
    homepage: writing,
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    async fetch() {
      const rows = await items(writing + 'wpjobboard/xml/rss/?filter=active&hide_filled%5B0%5D=1')
      if (!rows.some((row) => list(row.category).length)) throw Error('Missing writing categories')
      const now = Date.now()
      const jobs = new Map<string, RawJob>()
      for (const row of rows) {
        const tags = list(row.category).map(clean)
        if (!tags.includes('Freelance')) continue
        const job = brief(row, /^https:\/\/problogger\.com\/jobs\/job\/([a-z0-9_-]+)\/$/, now)
        if (job)
          jobs.set(job.externalId, {
            ...job,
            company: 'ProBlogger client',
            category: 'Writer',
            tags,
            contact: 'Platform',
          })
      }
      return [...jobs.values()]
    },
  },
  {
    id: 'work-with-indies',
    name: 'Work With Indies · Freelance',
    homepage: games,
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    async fetch(closed) {
      const rows = await items(games + 'careers/rss.xml')
      if (!rows.some((row) => str(row.description).includes('Tags: [')))
        throw Error('Missing indie tags')
      const now = Date.now()
      const jobs: RawJob[] = []
      const checked = new Set<string>()
      for (const row of rows) {
        const job = brief(row, /^https:\/\/www\.workwithindies\.com\/careers\/([a-z0-9_-]+)$/, now)
        if (!job || checked.has(job.externalId)) continue
        const tags = [...(job.description.split('Tags: ')[1] ?? '').matchAll(/\[([^\]]+)\]/g)].map(
          (m) => m[1],
        )
        const parts = job.title.match(/^(.+?) is hiring (?:an? )?(.+?) to work from (.+)$/i)
        if (!tags.includes('Freelance') || !parts) continue
        if (checked.size >= 10) break
        checked.add(job.externalId)
        await pause(1000)
        const page = await getText(job.url).catch((error) => {
          // A single withdrawn listing can remain in the RSS window.
          if (error instanceof Error && /^HTTP (404|410)$/.test(error.message)) return undefined
          throw error
        })
        if (page === undefined) {
          closed?.add(job.externalId)
          continue
        }
        const deadline = page.match(/"validThrough"\s*:\s*"(\d{4}-\d\d-\d\d)"/)?.[1]
        const ends = deadline ? Date.parse(deadline + 'T23:59:59Z') : Date.parse(job.expiresAt)
        if (!Number.isFinite(ends)) continue
        if (
          ends <= now ||
          /this (?:job|position) (?:has (?:expired|closed)|is no longer available)/i.test(page)
        ) {
          closed?.add(job.externalId)
          continue
        }
        const contact = indieChannel(page)
        if (!contact) continue
        const [, company, title, location] = parts
        jobs.push({
          ...job,
          title,
          company,
          location,
          tags,
          contact,
          category: tags.includes('Art & Animation') ? 'Design' : '',
          workplace: location === 'Anywhere' ? 'Remote' : '',
          description: job.description.split('Tags: ')[0].trim(),
          expiresAt: new Date(ends).toISOString(),
        })
      }
      return jobs
    },
  },
]
