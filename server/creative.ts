import { XMLParser } from 'fast-xml-parser'
import { isRow, str } from './boards.ts'
import { employer } from './employers.ts'
import { getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const studios = [
  employer('greenhouse', 'epicgames', 'Epic Games'),
  employer('lever', 'superside', 'Superside'),
  employer('ashby', 'pika', 'Pika'),
  employer('greenhouse', 'riotgames', 'Riot Games'),
  employer('lever', 'jamcity', 'Jam City'),
  employer('ashby', 'suno', 'Suno'),
  employer('greenhouse', 'digitalextremes', 'Digital Extremes'),
  employer('lever', 'kabam', 'Kabam'),
  employer('ashby', 'krea', 'Krea'),
  employer('greenhouse', 'bungie', 'Bungie'),
  employer('lever', 'theathletic', 'The Athletic'),
  employer('ashby', 'substack', 'Substack'),
  employer('greenhouse', 'scopely', 'Scopely'),
  employer('ashby', 'runway', 'Runway'),
  employer('greenhouse', '2k', '2K'),
  employer('greenhouse', 'rockstargames', 'Rockstar Games'),
  employer('greenhouse', 'naughtydog', 'Naughty Dog'),
  employer('greenhouse', 'hangar13', 'Hangar 13'),
  employer('greenhouse', 'figma', 'Figma'),
  employer('greenhouse', 'landor', 'Landor'),
  employer('greenhouse', 'voxmedia', 'Vox Media'),
  employer('greenhouse', 'forbes', 'Forbes'),
  employer('greenhouse', 'jobsforthefuture', 'Jobs for the Future'),
]

const day = 86_400_000
const boards = {
  'dribbble-jobs': ['Dribbble', 'https://dribbble.com/jobs', '.rss'],
  'indie-games': ['Work With Indies · Jobs', 'https://www.workwithindies.com/', 'careers/rss.xml'],
  'remote-game-jobs': ['Remote Game Jobs', 'https://remotegamejobs.com/', 'feed.rss'],
} as const
type Board = keyof typeof boards

export function creativeFeed(id: Board, xml: string, now = Date.now()): RawJob[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Invalid feed')
  const rows: unknown = new XMLParser({
    parseTagValue: false,
    isArray: (_, key) => key === 'rss.channel.item',
  }).parse(xml)?.rss?.channel?.item
  if (!Array.isArray(rows) || !rows.length) throw Error('Missing listings')
  const jobs = new Map<string, RawJob>()
  let recognized = 0
  for (const row of rows) {
    if (!isRow(row)) continue
    const url = str(row.link),
      headline = str(row.title),
      posted = Date.parse(str(row.pubDate))
    const description = str(row.description)
    const meta =
      id === 'dribbble-jobs'
        ? {
            externalId: url.match(/^https:\/\/dribbble\.com\/jobs\/(\d+)-[^/]+$/)?.[1],
            parts: headline.match(/^(.+?) is hiring for a position of (.+) in (.+)$/i),
          }
        : id === 'indie-games'
          ? {
              externalId: url.match(/^https:\/\/www\.workwithindies\.com\/careers\/([\w-]+)$/)?.[1],
              parts: headline.match(/^(.+?) is hiring (?:an? )?(.+?) to work from (.+)$/i),
            }
          : {
              externalId: url.match(/^https:\/\/remotegamejobs\.com\/jobs\/([\w-]+)$/)?.[1],
              parts: headline.match(/^(.+?) is hiring (.+?) \(Remote Job\)$/i),
            }
    if (!meta.externalId || !meta.parts || !Number.isFinite(posted)) continue
    recognized++
    if (posted > now || posted + 30 * day <= now) continue
    const [, company, title, location = ''] = meta.parts
    const tags = [...(description.split('Tags: ')[1] ?? '').matchAll(/\[([^\]]+)\]/g)].map((t) => t[1])
    if (id !== 'dribbble-jobs') tags.push('Games')
    jobs.set(meta.externalId, {
      externalId: meta.externalId,
      title,
      company,
      url,
      location,
      category: id === 'dribbble-jobs' ? 'Design' : undefined,
      workplace: id === 'remote-game-jobs' || location === 'Anywhere' ? 'Remote' : undefined,
      employment: tags.find((x) => /^(?:full[- ]time|part[- ]time|contract|freelance)$/i.test(x)),
      tags,
      description: description.split('Tags: ')[0].trim(),
      postedAt: new Date(posted).toISOString(),
      expiresAt: new Date(posted + 30 * day).toISOString(),
    })
  }
  if (recognized < rows.length / 2) throw Error('Incomplete creative feed')
  return [...jobs.values()]
}

export function commissioned(job: RawJob, now = Date.now()): RawJob | undefined {
  const posted = Date.parse(job.postedAt ?? '')
  if (
    !Number.isFinite(posted) ||
    posted > now ||
    posted + 120 * day <= now ||
    /\b(?:talent pool|future opportunit|open application|volunteer|unpaid)/i.test(job.title) ||
    !(
      /\bfreelanc(?:e|ers?)\b/i.test(job.title) ||
      (/contract/i.test(job.employment ?? '') &&
        /\b(?:independent contractor|freelance|project-based)\b/i.test(job.description))
    )
  )
    return
  const ends = Math.min(posted + 120 * day, job.expiresAt ? Date.parse(job.expiresAt) : Infinity)
  if (!Number.isFinite(ends) || ends <= now) return
  return { ...job, contact: 'Form', employment: 'Freelance', expiresAt: new Date(ends).toISOString() }
}

function projects(source: Source): Source {
  return {
    ...source,
    vertical: 'freelance',
    id: 'projects-' + source.id,
    name: source.name + ' · Freelance',
    complete: false,
    allowEmpty: true,
    async fetch() {
      const raw = await source.fetch()
      if (!raw.length) throw Error('Empty studio feed')
      return raw.map((j) => commissioned(j)).filter((j) => j !== undefined)
    },
  }
}
export const creative: Source[] = [
  ...studios,
  ...(Object.keys(boards) as Board[]).map((id) => {
    const [name, homepage, path] = boards[id]
    return {
      id,
      name,
      homepage,
      intervalHours: 6,
      fetch: async () => creativeFeed(id, await getText(homepage + path)),
    }
  }),
  projects(employer('lever', 'rws', 'RWS TrainAI')),
  projects(employer('greenhouse', 'toloka', 'Toloka')),
  projects(employer('greenhouse', 'vaynermedia', 'VaynerMedia')),
  projects(employer('greenhouse', 'ogilvy', 'Ogilvy')),
]
