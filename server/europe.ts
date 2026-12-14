import { XMLParser } from 'fast-xml-parser'
import { decode } from 'html-entities'
import { isRow, list, str, type Row } from './boards.ts'
import { getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const day = 86_400_000
const parser = new XMLParser({
  parseTagValue: false,
  ignoreAttributes: false,
  isArray: (_, path) => path === 'rss.channel.item' || path === 'feed.entry',
})
const text = (value: unknown) =>
  decode(
    str(isRow(value) ? value['#text'] : value)
      .slice(0, 60000)
      .replace(/<[^<>]{0,2048}>/g, ' '),
  )
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original post]')
    .replace(/\+?\d(?:[ ().-]*\d){8,}/g, '[number in original post]')
    .replace(/\s+/g, ' ')
    .trim()

type Board = {
  id: string
  name: string
  market: string
  language: string
  homepage: string
  feed: string
  path: RegExp
}

const feeds: Board[] = [
  {
    id: 'freelancehunt',
    name: 'Freelancehunt',
    market: 'Ukraine',
    language: 'en',
    homepage: 'https://freelancehunt.com/en/projects',
    feed: '/en/projects.rss',
    path: /^\/en\/project\/[^/]+\/(\d+)\.html$/,
  },
  {
    id: 'codeur',
    name: 'Codeur',
    market: 'France',
    language: 'fr',
    homepage: 'https://www.codeur.com/projects',
    feed: '/projects.rss',
    path: /^\/projects\/(\d+)-[^/]+$/,
  },
  {
    id: 'graphiste',
    name: 'Graphiste',
    market: 'France',
    language: 'fr',
    homepage: 'https://graphiste.com/projects',
    feed: '/projects.atom',
    path: /^\/projects\/(\d+)$/,
  },
  {
    id: 'freelance-bg',
    name: 'Freelance.bg',
    market: 'Bulgaria',
    language: 'bg',
    homepage: 'https://freelance.bg/',
    feed: '/freelance-projects-bg.xml',
    path: /^\/project-(\d+)\.html$/,
  },
  {
    id: 'crebs',
    name: 'Crebs',
    market: 'Italy',
    language: 'it',
    homepage: 'https://crebs.it/',
    feed: '/wpjobboard/xml/rss/all/',
    path: /^\/lavori\/([^/]+)\/$/,
  },
  {
    id: 'workspace-ru',
    name: 'Workspace · Tenders',
    market: 'Russia',
    language: 'ru',
    homepage: 'https://workspace.ru/tenders/',
    feed: '/tenders/rss/',
    path: /^\/tenders\/[^/]+-(\d+)\/$/,
  },
]

const rules: [RegExp, string][] = [
  [/traduct|rédact|copywriting|translation|перевод|превод|редакт/i, 'Writer'],
  [
    /graphis|maquette|logo|montage|video|photo|дизайн|лого|видео|design|illustrat|immersive|packaging/i,
    'Design',
  ],
  [
    /реклам|оптимизац|маркетинг|продвижен|smm|социалн|marketing|seo|référencement|publicit|réseaux sociaux/i,
    'Marketing',
  ],
  [/базы данных|нейросет|données|machine learning/i, 'Data'],
  [
    /разработ|сайт|приложение|софтуер|développ|web|application|programmeur|logiciel|e-commerce|wordpress/i,
    'Engineering',
  ],
]

// Date-only deadlines are inclusive through the publisher's last local day.
function endOfDay(year: number, month: number, date: number, timeZone: string) {
  const midnight = Date.UTC(year, month, date + 1)
  if (new Date(midnight - 1).getUTCDate() !== date) return NaN
  const offset = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit' }).format(midnight))
  return midnight - offset * 3600000 - 1000
}

function crebsDeadline(value: unknown) {
  const expiry = str(value)
    .toLowerCase()
    .match(/^(\d\d?) ([a-z]{3}) (\d{4})$/)
  if (!expiry) return NaN
  const month = 'gen feb mar apr mag giu lug ago set ott nov dic'.split(' ').indexOf(expiry[2])
  if (month < 0) return NaN
  return endOfDay(+expiry[3], month, +expiry[1], 'Europe/Rome')
}

function project(board: Board, row: Row, now: number): RawJob | undefined {
  const url = URL.parse(str(isRow(row.link) ? row.link['@_href'] : row.link))
  if (!url || url.origin !== new URL(board.homepage).origin || url.username || url.password) return
  const externalId = url.pathname.match(board.path)?.[1]
  const published = str(row.published ?? row.pubDate)
    .replace(/ EET$/, ' +0200')
    .replace(/ EEST$/, ' +0300')
  const start = Date.parse(published)
  if (!externalId || !Number.isFinite(start) || start > now) return

  let title = text(row.title)
  let description = text(row.content ?? row.description)
  let tags = list(row.category).map(text)
  let company = board.name + ' client'
  let location = ''
  let salary = ''
  let expiry = start + 14 * day
  switch (board.id) {
    case 'freelancehunt': {
      const budget = title.match(/ - (\d+(?:[.,]\d+)?\s*(?:UAH|USD|EUR|PLN))$/)
      if (budget) {
        title = title.slice(0, -budget[0].length)
        salary = budget[1]
      }
      break
    }
    case 'codeur': {
      const header = text(
        str(isRow(row.description) ? row.description['#text'] : row.description).match(
          /<p>(.*?)<\/p>/s,
        )?.[1],
      )
      const fields = header.match(/^Budget\s*:\s*(.+?)\s*-\s*Catégories?\s*:\s*(.+)$/i)
      if (fields) {
        salary = fields[1]
        tags = fields[2].split(',').map((s) => s.trim())
        description = description.slice(header.length)
      }
      description = description.replace(/Voir ce projet sur Codeur$/i, '').trim()
      break
    }
    case 'graphiste':
      tags = (Array.isArray(row.category) ? row.category : [row.category])
        .filter(isRow)
        .map((c) => text(c['@_label']))
        .filter(Boolean)
      break
    case 'freelance-bg':
      if (/^(предлагам|търся работа)/i.test(title)) return
      break
    case 'workspace-ru': {
      const deadline = description.match(/Крайний срок приема заявок\s*:\s*(\d{2})\.(\d{2})\.(\d{4})/)
      if (!deadline || +deadline[2] < 1 || +deadline[2] > 12) return
      expiry = endOfDay(+deadline[3], +deadline[2] - 1, +deadline[1], 'Europe/Moscow')
      // The publisher embeds tender metadata and the client brief in a single HTML field.
      const service = description.match(/Требуемая услуга\s*:\s*(.+?)\s*Дата публикации\s*:/)?.[1]
      tags = service ? ['Tender', service] : ['Tender']
      salary = description.match(/Бюджет\s*:\s*(.+?)\s*Описание проекта\s*:/)?.[1] ?? ''
      description = description.split(/Описание проекта\s*:\s*/).at(-1) ?? ''
      break
    }
    case 'crebs':
      if (str(row.tipocontratto) !== 'Freelance') return
      expiry = crebsDeadline(row.expires_at)
      company = text(row.azienda) || company
      location = text(row.crebslocation)
      break
  }
  if (
    !Number.isFinite(expiry) ||
    expiry <= now ||
    !title ||
    !description ||
    /\b(?:unpaid|no longer accepting|ddos|fake reviews?|multithreaded flood|for free)\b|(?:multi.threaded|high.volume).{0,80}(?:gb\/s|flood|requests per second)|non rémunéré|проект закрыт|тендер заверш[её]н/i.test(
      title + ' ' + description,
    )
  )
    return
  const category =
    board.id === 'graphiste'
      ? 'Design'
      : rules.find(([pattern]) => pattern.test(tags.join(' ') + ' ' + title))?.[1] || tags.join(' ')
  return {
    externalId,
    url: url.href,
    title,
    description,
    company,
    location,
    tags,
    category,
    salary,
    employment: 'Freelance',
    contact: 'Platform',
    language: board.language,
    market: board.market,
    postedAt: new Date(start).toISOString(),
    expiresAt: new Date(expiry).toISOString(),
  }
}

export const europe: Source[] = feeds.map((board) => ({
  id: board.id,
  name: board.name,
  homepage: board.homepage,
  market: board.market,
  vertical: 'freelance',
  intervalHours: 4,
  allowEmpty: board.id === 'crebs',
  async fetch() {
    const body = await getText(new URL(board.feed, board.homepage).href)
    if (/<!DOCTYPE|<!ENTITY/i.test(body)) throw Error('Unexpected XML declaration')
    const doc = parser.parse(body)
    const rows: unknown = board.id === 'graphiste' ? doc.feed?.entry : doc.rss?.channel?.item
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      (board.id === 'crebs' && !rows.some((r) => isRow(r) && str(r.tipocontratto)))
    )
      throw Error('Missing project feed')
    const unique = new Map<string, RawJob>()
    const now = Date.now()
    for (const row of rows) {
      if (!isRow(row)) continue
      const job = project(board, row, now)
      if (job) unique.set(job.externalId, job)
    }
    return [...unique.values()]
  },
}))
