import { setTimeout as pause } from 'node:timers/promises'
import { decode } from 'html-entities'
import { compile } from 'html-to-text'
import iso from 'i18n-iso-countries'
import { isRow, salary, str } from './boards.ts'
import { getJSON, getText } from './http.ts'
import type { RawJob, Source } from './types.ts'

const people = 'https://www.peopleperhour.com/freelance-jobs'
const brazil = 'https://www.99freelas.com.br'
const guru = 'https://www.guru.com'
const notices = 'https://projects.worldbank.org/en/projects-operations/procurement-detail/'
const individuals =
  'https://search.worldbank.org/api/v2/procnotices?format=json&rows=500&notice_type=Request%20for%20Expression%20of%20Interest&procurement_method_code=INDV'
const names = new Intl.DisplayNames('en', { type: 'region' })
const country = (code: string) =>
  /^[A-Z]{2}$/.test(code) && iso.isValid(code) ? names.of(code)?.replace(' SAR China', '') : undefined
const plain = compile({
  wordwrap: false,
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
  ],
})
// Leave contact details and attached files at the original notice.
function brief(value: unknown, limit = 2200) {
  return plain(decode(str(value).slice(0, 20_000)))
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/g, '[email in original]')
    .replace(/\+?\d(?:[ ().-]*\d){8,}/g, '[number in original]')
    .trim()
    .slice(0, limit)
}

function openDates(posted: number, expires: number, now: number) {
  if (!(posted > 0 && posted <= now && expires > now && expires < 8.64e15)) return
  return { postedAt: new Date(posted).toISOString(), expiresAt: new Date(expires).toISOString() }
}
const unpaid =
  /\b(?:unpaid (?:project|work|role|position)|pro bono|no compensation|volunteers? only|sem remuneração|não remunerad[ao]|trabalho voluntário|position filled|no longer accepting)\b/i
const wbCountries = new Map(
  Object.entries({
    'Congo, Democratic Republic of': 'CD',
    'Congo, Republic of': 'CG',
    "Cote d'Ivoire": 'CI',
    'Gambia, The': 'GM',
    'Kyrgyz Republic': 'KG',
    "Lao People's Democratic Republic": 'LA',
    'Micronesia, Federated States of': 'FM',
    'Somalia, Federal Republic of': 'SO',
    'St Maarten': 'SX',
    'Syrian Arab Republic': 'SY',
    Turkiye: 'TR',
  }),
)
const languages = new Map(
  Object.entries({
    English: 'en',
    French: 'fr',
    'Spanish; Castilian': 'es',
    Spanish: 'es',
    Portuguese: 'pt',
    Arabic: 'ar',
    Russian: 'ru',
  }),
)

export function worldBankNotices(body: unknown, now = Date.now()): RawJob[] {
  if (
    !isRow(body) ||
    !Array.isArray(body.procnotices) ||
    !body.procnotices.some(
      (r) =>
        isRow(r) &&
        r.procurement_method_code === 'INDV' &&
        r.submission_deadline_date &&
        r.contact_email,
    )
  )
    throw Error('Missing individual consultant notices')
  const rows: RawJob[] = []
  for (const r of body.procnotices) {
    if (
      !isRow(r) ||
      r.notice_status !== 'Published' ||
      r.procurement_method_code !== 'INDV' ||
      r.notice_type !== 'Request for Expression of Interest' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(r.contact_email)) ||
      !/[\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,30}\b/i.test(decode(str(r.notice_text)))
    )
      continue
    // Dates in the API are UTC midnights. The separate deadline clock is local to the buyer.
    const dates = openDates(
      Date.parse(str(r.submission_date)),
      Date.parse(str(r.submission_deadline_date)),
      now,
    )
    const externalId = str(r.id)
    if (!dates || !/^OP\d+$/.test(externalId)) continue
    const company = brief(r.contact_organization, 180)
    const title = brief(r.bid_description, 300)
    const description = brief(r.notice_text)
    if (!company || !title || !description) continue
    const place = str(r.project_ctry_name)
    const code = wbCountries.get(place) ?? iso.getAlpha2Code(place, 'en')
    rows.push({
      ...dates,
      externalId,
      title,
      company,
      url: notices + externalId,
      description,
      contact: 'Email',
      language: languages.get(str(r.notice_lang_name)),
      market: code ? country(code) : undefined,
      employment: 'Freelance',
      tags: ['Email for enquiries', 'Individual consultant', externalId],
    })
  }
  return rows
}

export function peoplePerHour(html: string, now = Date.now()): RawJob[] {
  const state = html.match(/window\.PPHReact\.initialState=([\s\S]*?);\s*window\.PPHReact\.data=/)?.[1]
  const payload: unknown = state && JSON.parse(state)
  if (!isRow(payload) || !isRow(payload.entities) || !isRow(payload.entities.projects))
    throw Error('Missing project data')
  const rows: RawJob[] = []
  for (const record of Object.values(payload.entities.projects)) {
    if (!isRow(record) || record.type !== 'projects' || !isRow(record.attributes)) continue
    const r = record.attributes
    if (
      r.item_type !== 'job' ||
      r.item_state !== 'open' ||
      r.privacy !== 'P' ||
      r.open !== true ||
      r.underModeration !== false
    )
      continue
    const dates = openDates(Date.parse(str(r.posted_dt) + 'Z'), Date.parse(str(r.expiry_dt) + 'Z'), now)
    const externalId = str(record.id)
    const url = str(r.url)
    if (
      !dates ||
      !/^\d+$/.test(externalId) ||
      !url.startsWith(people + '/') ||
      !url.endsWith('-' + externalId)
    )
      continue
    const title = brief(r.title, 300)
    const description = brief(r.proj_desc)
    if (!title || !description || unpaid.test(title + ' ' + description)) continue
    const category = isRow(r.category) ? str(r.category.cate_name) : ''
    const specialty = isRow(r.sub_category) ? str(r.sub_category.subcate_name) : ''
    const location = country(str(r.where_can_bid))
    const market = isRow(r.client) ? country(str(r.client.country_code)) : undefined
    rows.push({
      ...dates,
      externalId,
      url,
      title,
      description,
      company: 'PeoplePerHour client',
      contact: 'Platform',
      employment: 'Freelance',
      category: specialty || category,
      tags: [category, specialty].filter(Boolean),
      market,
      location,
      workplace: ['remote', 'remote_country'].includes(str(r.location_type))
        ? 'Remote'
        : r.location_type === 'onsite'
          ? 'On-site'
          : undefined,
      salary: salary(r.budget, r.budget, r.currency, r.project_type === 'hourly' ? 'per hour' : ''),
    })
  }
  return rows
}

export function freelas(html: string, now = Date.now()): RawJob[] {
  const cards = html.split(/<li [^>]*class="[^"]*\bresult-item\b[^"]*"/).slice(1)
  if (!cards.length) throw Error('Missing project cards')
  const rows: RawJob[] = []
  for (const card of cards) {
    const externalId = card.match(/data-id="(\d+)"/)?.[1]
    const path = card.match(/href="(\/project\/[\w-]+)(?:\?[^"]*)?"/)?.[1]
    const title = brief(card.match(/data-nome="([^"]+)"/)?.[1], 300)
    const description = brief(
      card.match(/class="item-text description formatted-text" data-content="([^"]+)"/)?.[1],
    )
    const dates = openDates(
      Number(card.match(/class="datetime" cp-datetime="(\d{13})"/)?.[1]),
      Number(card.match(/class="datetime-restante" cp-datetime="(\d{13})"/)?.[1]),
      now,
    )
    if (
      !dates ||
      !externalId ||
      !path?.endsWith('-' + externalId) ||
      !title ||
      !description ||
      unpaid.test(title + ' ' + description)
    )
      continue
    const category = brief(card.match(/class="item-text information">\s*([^|<]+)/)?.[1], 100)
    rows.push({
      ...dates,
      externalId,
      url: brazil + path,
      title,
      description,
      category,
      tags: category ? [category] : [],
      language: 'pt',
      market: 'Brazil',
      company: '99Freelas client',
      contact: 'Platform',
      employment: 'Freelance',
    })
  }
  return rows
}

export function guruProjects(html: string, now = Date.now()): RawJob[] {
  const cards = html.split('<div class="jobRecord__meta">').slice(1)
  if (!cards.length) throw Error('Missing quote cards')
  const rows: RawJob[] = []
  for (const card of cards) {
    const match = card.match(/href="(\/jobs\/[\w-]+\/(\d+))(?:&[^"]*)?">([^<]+)<\/a>/)
    if (!match || !card.includes('title="Send a Quote"')) continue
    const [, path, externalId, heading] = match
    const posted = str(card.match(/Posted\s+<strong>([^<]+)<\/strong>/)?.[1])
    const relative = posted.match(/^(\d+) (hr|hour|min)s? ago$/)
    const age = relative ? Number(relative[1]) * (relative[2] === 'min' ? 60_000 : 3_600_000) : 0
    const opened = relative
      ? Math.floor((now - age) / 3_600_000) * 3_600_000
      : Date.parse(posted.replace(/^on /, '') + ' UTC')
    const expiry = card.match(/Send before <strong>([A-Z][a-z]+ \d+, \d{4})<\/strong>/)?.[1]
    if (!expiry) continue
    const dates = openDates(opened, Date.parse(expiry + ' UTC'), now)
    const title = brief(heading, 300)
    const description = brief(card.match(/class="jobRecord__desc"[^>]*>([\s\S]*?)<\/p>/)?.[1])
    const salary = brief(card.match(/class="jobRecord__budget">([\s\S]*?)<\/div>/)?.[1], 200)
    if (
      !dates ||
      !title ||
      !description ||
      unpaid.test(title + ' ' + description) ||
      /^(i am|i'm) (a )?(job hunter|looking for work)/i.test(description)
    )
      continue
    rows.push({
      ...dates,
      externalId,
      url: guru + path,
      title,
      description,
      salary,
      company: 'Guru client',
      contact: 'Platform',
      employment: 'Freelance',
    })
  }
  return rows
}

// A capped rolling window per board. Stop on repeated cards or an exhausted page.
async function pages(url: (page: number) => string, parse: (html: string) => RawJob[], limit: number) {
  const results = new Map<string, RawJob>()
  for (let page = 1; page <= limit; page++) {
    if (page > 1) await pause(1100)
    const before = results.size
    for (const job of parse(await getText(url(page)))) results.set(job.externalId, job)
    if (results.size === before) break
  }
  return [...results.values()]
}
const query = (base: string) => (page: number) => (page === 1 ? base : base + '?page=' + page)
export const worldwide: Source[] = [
  {
    id: 'worldbank-individuals',
    name: 'World Bank · Individual consultants',
    homepage: 'https://projects.worldbank.org/en/projects-operations/procurement',
    intervalHours: 12,
    vertical: 'freelance',
    allowEmpty: true,
    fetch: async () => worldBankNotices(await getJSON(individuals)),
  },
  {
    id: 'peopleperhour',
    name: 'PeoplePerHour',
    homepage: people,
    intervalHours: 8,
    vertical: 'freelance',
    fetch: () => pages(query(people), peoplePerHour, 12),
  },
  {
    id: '99freelas',
    name: '99Freelas',
    homepage: brazil + '/projects',
    intervalHours: 8,
    vertical: 'freelance',
    market: 'Brazil',
    fetch: () => pages(query(brazil + '/projects'), freelas, 15),
  },
  {
    id: 'guru-projects',
    name: 'Guru',
    homepage: guru + '/d/jobs/',
    intervalHours: 12,
    vertical: 'freelance',
    fetch: () =>
      pages((page) => guru + '/d/jobs/' + (page === 1 ? '' : 'pg/' + page + '/'), guruProjects, 8),
  },
]
