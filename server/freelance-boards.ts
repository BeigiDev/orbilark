import { setTimeout as pause } from 'node:timers/promises'
import { XMLParser } from 'fast-xml-parser'
import { decode } from 'html-entities'
import { isRow, str } from './boards.ts'
import { getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const day = 86_400_000
const wp = 'https://jobs.wordpress.net/'
const writing = 'https://www.freedomwithwriting.com/freedom/'
const unpaid =
  /\b(?:pro bono|unpaid|volunteers? only|no (?:payment|budget|compensation|pay)|for free|applications? closed|position filled|no longer accepting|does(?:n't|n’t| not) pay|closed for submissions)\b/i
const text = (value: string) =>
  decode(value.slice(0, 60000).replace(/<[^<>]{0,2048}>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
const redact = (value: string) =>
  text(value).replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original post]')

// Only request project details from the board itself. The homepage also carries
// an unrelated directory of professionals advertising their own services.
export function wordpressProjects(html: string) {
  const cards = [
    ...html.matchAll(
      /<a href="https:\/\/jobs\.wordpress\.net\/job\/([a-z0-9_-]+)\/" class="job-card"[^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ]
  if (!cards.length) throw Error('Missing WordPress job cards')
  return cards
    .flatMap(([, slug, card]) => {
      const title = redact(card.match(/<h2 class="job-card__title">([^<]+)<\/h2>/)?.[1] ?? '')
      const project = /<span>(?:&#128196;|📄)?\s*Project\s*<\/span>/i.test(card)
      return title && project ? [{ slug, title, remote: /\bRemote\s*<\/span>/i.test(card) }] : []
    })
    .slice(0, 10)
}

export function wordpressBrief(
  card: ReturnType<typeof wordpressProjects>[number],
  html: string,
  now = Date.now(),
): RawJob | undefined {
  const sidebar = html.match(/<aside class="job-sidebar">([\s\S]*?)<\/aside>/)?.[1]
  const description = redact(html.match(/<div class="job-detail__body">([\s\S]*?)<\/div>/)?.[1] ?? '')
  const posted = Date.parse(
    html.match(/<time class="entry-date published" datetime="([^"]+)"/)?.[1] ?? '',
  )
  if (!sidebar || !description || !Number.isFinite(posted)) throw Error('Missing WordPress job details')
  const fields = new Map(
    [
      ...sidebar.matchAll(
        /class="job-sidebar__detail-label">([^<]+)<\/span>\s*<span class="job-sidebar__detail-value">([^<]+)<\/span>/g,
      ),
    ].map(([, label, value]) => [label, redact(value)]),
  )
  const company = fields.get('Company')
  const salary = fields.get('Budget') ?? ''
  const location = fields.get('Location')
  const expiry = posted + 21 * day
  if (
    !company ||
    fields.get('Job Type') !== 'Project' ||
    /^(?:free|volunteer|[$£€]?0(?:[.,]00)?)$/i.test(salary) ||
    expiry <= now ||
    posted > now ||
    unpaid.test([card.title, description, salary].join(' '))
  )
    return
  // Apply Now can point to an arbitrary recruiter or ATS. Only accept the
  // board's explicit public mail link and leave its address on the board.
  if (
    !/<div class="job-sidebar__apply">\s*<a href="mailto:[^"\s@]+@[^"\s]+"[^>]*>\s*Apply via Email\s*<\/a>/i.test(
      sidebar,
    )
  )
    return
  return {
    externalId: card.slug,
    title: card.title,
    url: wp + 'job/' + card.slug + '/',
    company,
    description,
    contact: 'Email',
    employment: 'Freelance',
    salary,
    location: location === 'N/A' ? '' : location,
    workplace: card.remote ? 'Remote' : '',
    postedAt: new Date(posted).toISOString(),
    expiresAt: new Date(expiry).toISOString(),
    tags: ['WordPress'],
  }
}

// A call may link directly to an editor's instructions rather than print the
// address in the roundup. Only exact, manually checked submission pages qualify.
// Never request URLs supplied by a feed. Recheck routes when the page changes.
const publisherRoutes = new Map<string, 'Email' | 'Form'>([
  ['https://crushingcolonialism.org/call-for-submissions/', 'Email'],
  ['https://www.technologyreview.com/how-to-pitch-mit-technology-review/', 'Email'],
  ['https://sickmagazine.org/submit', 'Email'],
  ['https://lakeermag.com/submissions/', 'Email'],
  ['https://www.ceramicsnow.org/news/ceramics-now-announces-a-call-for-papers/', 'Email'],
  ['https://www.weftmagazine.com/contribute-to-weft/', 'Form'],
  ['https://artjewelryforum.org/original-content-submission/', 'Form'],
  ['https://www.afar.com/about/pitch-guidelines', 'Form'],
])
function deadline(value: string, posted: number) {
  const date = value.match(
    /\b(?:through|due|until|deadline:?|close)\s+(?:by |on )?([A-Z][a-z]+ \d{1,2})(?:\w{2})?(?:,? (20\d\d))?\b/i,
  )
  const year = new Date(posted).getUTCFullYear()
  const end = date ? Date.parse(date[1] + ' ' + (date[2] || year) + ' 23:59:59 UTC') : NaN
  return Math.min(posted + 14 * day, Number.isFinite(end) ? end : Infinity)
}

export function editorialCalls(xml: string, now = Date.now()): RawJob[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Unexpected XML declaration')
  const parser = new XMLParser({
    parseTagValue: false,
    isArray: (_, path) => path === 'rss.channel.item',
  })
  const rows: unknown = parser.parse(xml)?.rss?.channel?.item
  if (!Array.isArray(rows) || !rows.some((row) => isRow(row) && str(row['content:encoded'])))
    throw Error('Missing writing feed')
  const seen = new Set<string>()
  const jobs: RawJob[] = []
  for (const row of rows) {
    if (!isRow(row) || !/Calls for Pitches/i.test(str(row.title))) continue
    const url = str(row.link)
    const posted = Date.parse(str(row.pubDate))
    if (!url.startsWith(writing) || !Number.isFinite(posted) || posted > now || posted + 14 * day <= now)
      continue
    // The feed repeats calls in successive editions. Keep the latest evidence
    // for each headline and keep the roundup author's contact out of scope.
    const cards = str(row['content:encoded']).split('<div class="post-card">').slice(1)
    if (!cards.length) throw Error('Missing editorial calls')
    for (const card of cards) {
      const title = redact(card.match(/<h3>([^<]+)<\/h3>/)?.[1] ?? '')
      const body = card.match(/<div class="post-content">([\s\S]*?)<\/div>/)?.[1] ?? ''
      const description = redact(body)
      const company = title.split(/\s+(?:is|are|seeks|announces|wants|invites|needs)\s+/i)[0]
      const expiry = deadline(description, posted)
      if (!title || !company || seen.has(title)) continue
      seen.add(title)
      if (expiry <= now || unpaid.test(title + ' ' + description)) continue
      const rates = description.match(
        /[$£€][\d,]+(?:\.\d+)?(?:\s*(?:to|–|-)\s*[$£€]?[\d,]+(?:\.\d+)?)?\s*(?:per (?:published )?(?:article|piece|essay|word|post)|for [\d,]+ words)?|\b\d+(?:\.\d+)? cents per word/gi,
      )
      const salary = rates
        ?.map((s) => s.trim())
        .slice(0, 3)
        .join(' · ')
      if (
        !salary &&
        !/\b(?:pays?|paid|compensates|honorarium|payment|cents per word)\b/i.test(description)
      )
        continue
      const directEmail =
        /(?:send|email) (?:your )?(?:pitches|proposals|submissions) to\s*<a href="mailto:[^"\s@]+@[^"\s]+"/i.test(
          body,
        )
      const route = [...body.matchAll(/<a href="([^"]+)"/gi)]
        .map((m) => m[1])
        .find((href) => publisherRoutes.has(href))
      const contact = directEmail ? 'Email' : route ? publisherRoutes.get(route) : undefined
      if (!contact) continue
      const target = directEmail
        ? url + '#:~:text=' + encodeURIComponent(title).replaceAll('-', '%2D')
        : route!
      jobs.push({
        externalId: title,
        title,
        company,
        url: target,
        contact,
        description,
        employment: 'Freelance',
        category: 'Writer',
        tags: ['Editorial', 'Pitch'],
        salary,
        postedAt: new Date(posted).toISOString(),
        expiresAt: new Date(expiry).toISOString(),
      })
    }
  }
  return jobs
}

export const freelanceBoards: Source[] = [
  {
    id: 'wordpress-projects',
    name: 'WordPress Jobs · Projects',
    homepage: wp,
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    async fetch(closed) {
      const projects = wordpressProjects(await getText(wp))
      const jobs: RawJob[] = []
      for (const card of projects) {
        await pause(900)
        try {
          const brief = wordpressBrief(card, await getText(wp + 'job/' + card.slug + '/'))
          if (brief) jobs.push(brief)
          else closed?.add(card.slug)
        } catch (error) {
          if (!(error instanceof Error && /^HTTP (?:404|410)$/.test(error.message))) throw error
          closed?.add(card.slug)
        }
      }
      return jobs
    },
  },
  {
    id: 'editorial-pitches',
    name: 'Freedom With Writing',
    homepage: writing,
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    fetch: async () => editorialCalls(await getText(writing + 'feed/')),
  },
]
