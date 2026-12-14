import { setTimeout as pause } from 'node:timers/promises'
import { decode } from 'html-entities'
import { isRow, salary, str } from './boards.ts'
import { getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const day = 86_400_000
const clean = (value: unknown) =>
  decode(
    str(value)
      .slice(0, 12000)
      .replace(/<[^<>]{0,2048}>/g, ' '),
  )
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original post]')
    .replace(/\s+/g, ' ')
    .trim()

type Brief = Pick<
  RawJob,
  'title' | 'externalId' | 'salary' | 'tags' | 'language' | 'description' | 'contact'
> & {
  path: string
  posted: number
  ends: number
}
type Board = Pick<Source, 'id' | 'name' | 'homepage' | 'market'> & {
  pages?: number
  parse: (html: string, now: number) => (Brief | undefined)[]
}

// These are rolling public indexes. Never fetch user profiles or follow arbitrary
// links in a post. Only move to the next numbered page if the index offers one.
function projects({ pages = 1, parse, ...board }: Board): Source {
  const origin = new URL(board.homepage).origin
  return {
    ...board,
    vertical: 'freelance',
    intervalHours: 6,
    allowEmpty: true,
    async fetch(closed) {
      const now = Date.now()
      const jobs = new Map<string, RawJob>()
      for (let page = 1; page <= pages; page++) {
        if (page > 1) await pause(1200)
        const body = await getText(board.homepage + (page === 1 ? '' : '?page=' + page))
        const cards = parse(body, now)
        let recognized = 0
        for (const brief of cards) {
          if (
            !brief?.externalId ||
            !brief.title ||
            !Number.isFinite(brief.posted) ||
            !Number.isFinite(brief.ends)
          )
            continue
          recognized++
          const { posted, ends, path, ...fields } = brief
          if (ends <= now) {
            closed?.add(fields.externalId)
            continue
          }
          if (posted > now || posted < now - 60 * day || ends > now + 365 * day) continue
          if (
            /\b(?:fake reviews?|verify your identity|id verification|unpaid)\b/i.test(
              fields.title + ' ' + fields.description,
            )
          )
            continue
          jobs.set(fields.externalId, {
            contact: 'Platform',
            ...fields,
            url: origin + path,
            company: board.name + ' client',
            employment: 'Freelance',
            market: board.market,
            postedAt: new Date(posted).toISOString(),
            expiresAt: new Date(ends).toISOString(),
          })
        }
        if (!cards.length || recognized < cards.length / 2)
          throw Error('Missing or incomplete project cards')
        if (!body.includes('?page=' + (page + 1) + '"')) break
      }
      return [...jobs.values()]
    },
  }
}

const mostaql = projects({
  id: 'mostaql',
  name: 'Mostaql',
  homepage: 'https://mostaql.com/projects',
  pages: 10,
  parse(html) {
    return html
      .split('<tr class="project-row">')
      .slice(1)
      .map((card) => {
        const link = card.match(
          /href="https:\/\/mostaql\.com(\/project\/(\d+)-[^"\/\s]+)"[^>]*>([\s\S]*?)<\/a>/,
        )
        const date = card.match(
          /<time datetime="(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)"[^>]*itemprop="datePublished"/,
        )
        if (!link || !date) return
        const posted = Date.parse(date[1].replace(' ', 'T') + 'Z')
        return {
          path: link[1],
          externalId: link[2],
          title: clean(link[3]),
          language: 'ar',
          posted,
          ends: posted + 14 * day,
          description: clean(card.match(/class="details-url"[^>]*>([\s\S]*?)<\/a>/)?.[1]),
        }
      })
  },
})
const khamsat = projects({
  id: 'khamsat',
  name: 'Khamsat',
  homepage: 'https://khamsat.com/community/requests',
  pages: 5,
  parse(html) {
    return html
      .split('<h3 class="row-name topic-title">')
      .slice(1)
      .map((card) => {
        const link = card.match(
          /<a href="(\/community\/requests\/(\d+)-[^"\/\s]+)"[^>]*>([\s\S]*?)<\/a>/,
        )
        if (!link) return
        // The second timestamp is the most recent reply, not the creation date.
        const posted = Date.parse(card.match(/class="when-wide"><time datetime="([^"]+)"/)?.[1] ?? '')
        return {
          path: link[1],
          externalId: link[2],
          title: clean(link[3]),
          language: 'ar',
          posted,
          ends: posted + 10 * day,
          contact: 'Reply' as const,
          description: '',
        }
      })
  },
})

const coconala = projects({
  id: 'coconala',
  name: 'Coconala',
  homepage: 'https://coconala.com/requests',
  market: 'Japan',
  pages: 7,
  parse(html) {
    return html
      .split('class="c-searchItemWrapper ')
      .slice(1)
      .map((card) => {
        const link = card.match(/href="\/requests\/(\d+)"/)
        const date = card.match(/title="(\d{4})年(\d+)月(\d+)日 [^"]{1,8} (\d+):(\d+)"/)
        const due = card.match(/class="c-itemTileLine_remainingDate[^>]*>\s*（(\d+)月(\d+)日まで）/)
        if (!link || !date || (!due && !card.includes('class="c-itemTileLine_remainingFinished"')))
          return
        const [, year, month, dateOfMonth, hour, minute] = date.map(Number)
        const posted = Date.UTC(year, month - 1, dateOfMonth, hour - 9, minute)
        // Japanese closing dates omit the year. The last day includes the entire JST day.
        const ends = due
          ? Date.UTC(year + (Number(due[1]) < month ? 1 : 0), Number(due[1]) - 1, Number(due[2]), 15)
          : 0
        return {
          path: '/requests/' + link[1],
          externalId: link[1],
          language: 'ja',
          posted,
          ends,
          title: clean(card.match(/class="c-itemInfo_title"[^>]*><a [^>]+>([\s\S]*?)<\/a>/)?.[1]),
          description: clean(card.match(/class="c-itemInfo_description"[^>]*>([\s\S]*?)<\/div>/)?.[1]),
          salary: clean(
            card.match(/class="d-requestBudget_wrapper"[^>]*>([\s\S]{1,600}?)<\/div><\/div>/)?.[1],
          ),
        }
      })
  },
})

function skills(value: unknown, key: string) {
  return Array.isArray(value)
    ? value
        .filter(isRow)
        .map((tag) => clean(tag[key]))
        .filter(Boolean)
    : []
}
const ponisha = projects({
  id: 'ponisha',
  name: 'Ponisha',
  homepage: 'https://ponisha.ir/search/projects',
  market: 'Iran',
  parse(html) {
    const script = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    if (!script) return []
    const queries: unknown = JSON.parse(script[1])?.props?.pageProps?.dehydratedState?.queries
    if (!Array.isArray(queries)) return []
    const items: unknown = queries.find((q) => q?.queryKey?.[0] === 'search')?.state?.data?.data
    if (!Array.isArray(items)) return []
    return items.map((row) => {
      if (!isRow(row) || !/^\d+$/.test(str(row.id)) || !str(row.slug)) return
      return {
        path: '/project/' + row.id + '/' + encodeURIComponent(str(row.slug)),
        externalId: str(row.id),
        posted: Number(row.approved_at),
        ends: Number(row.bidding_closed_at),
        language: 'fa',
        title: clean(row.title),
        description: clean(row.description),
        tags: skills(row.skills, 'title'),
      }
    })
  },
})

// Next.js serializes the public project preview list in string chunks.
// Decode the JSON arrays and the specific data frame without executing scripts.
function belancerItems(html: string): unknown[] {
  const stream = Array.from(
    html.matchAll(/<script>self\.__next_f\.push\((\[1,[^\n]*?\])\)<\/script>/g),
    (m) => JSON.parse(m[1])[1],
  ).join('')
  for (const frame of stream.split('\n')) {
    if (!frame.includes('"list":{"items":')) continue
    const items: unknown = JSON.parse(frame.slice(frame.indexOf(':') + 1))?.[1]?.[3]?.initial?.list
      ?.items
    if (Array.isArray(items)) return items
  }
  return []
}
const belancer = projects({
  id: 'belancer',
  name: 'Belancer',
  homepage: 'https://belancer.com/projects',
  market: 'Bangladesh',
  parse(html) {
    return belancerItems(html).map((row) => {
      if (!isRow(row) || !/^[a-z0-9-]+$/.test(str(row.slug))) return
      const title = clean(row.title)
      const description = clean(row.story_preview)
      const budget =
        isRow(row.budget) && row.budget_hidden === false && row.currency === 'BDT' ? row.budget : null
      return {
        path: '/projects/' + row.slug,
        externalId: str(row.id),
        title,
        description,
        posted: Date.parse(str(row.published_at)),
        ends: row.status === 'live' ? Date.parse(str(row.closes_at)) : 0,
        language: /\p{Script=Bengali}/u.test(title + description) ? 'bn' : undefined,
        salary: budget
          ? salary(Number(budget.min_minor) / 100, Number(budget.max_minor) / 100, 'BDT')
          : '',
        tags: skills(row.skills, 'name_en'),
      }
    })
  },
})

const workchest = projects({
  id: 'workchest',
  name: 'WorkChest',
  homepage: 'https://workchest.com/recent-projects',
  market: 'Pakistan',
  parse(html, now) {
    return html
      .split('<div class="jobsbox">')
      .slice(1)
      .map((card) => {
        const link = card.match(
          /href="https:\/\/workchest\.com(\/project-detail\/([A-Za-z0-9=]+)\/[^"/\s]+)"[^>]*>\s*Apply Now<\/a>/,
        )
        const date = card.match(/Posted: <b>(\d+) (minute|hour|day|week|month)s? ago<\/b>/)
        if (!link || !date) return
        const units: Record<string, number> = {
          minute: 60000,
          hour: 3600000,
          day,
          week: 7 * day,
          month: 30 * day,
        }
        const posted = now - Number(date[1]) * units[date[2]]
        return {
          path: link[1],
          externalId: link[2],
          title: clean(card.match(/<h3>([\s\S]*?)<\/h3>/)?.[1]),
          description: clean(card.match(/<p>([\s\S]*?)<\/p>/)?.[1]),
          posted,
          ends: posted + 21 * day,
        }
      })
  },
})
export const asia: Source[] = [mostaql, khamsat, coconala, ponisha, belancer, workchest]
