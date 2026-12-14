import { z } from 'zod'
import { getJSON } from './http.ts'
import type { RawJob, Source } from './types.ts'

const required = z.string().trim().min(1)
const text = z.string().nullish()
const location = z.object({
  city: text,
  country: text,
  countryCode: text,
  hidden: z.boolean().nullish(),
  country_code: text,
  note: text,
})
const locations = z.array(location).nullish()
const widget = z.object({
  name: required,
  jobs: z.array(
    z.object({
      shortcode: required,
      title: required,
      url: required,
      description: text,
      employment_type: text,
      department: text,
      telecommuting: z.boolean().nullish(),
      published_on: text,
      country: text,
      city: text,
      locations,
    }),
  ),
})
const money = z.union([z.number(), z.string()]).nullish()
const offers = z.object({
  offers: z.array(
    z.object({
      id: z.number().int(),
      status: required,
      title: required,
      careers_url: required,
      description: text,
      requirements: text,
      department: text,
      employment_type_code: text,
      published_at: text,
      close_at: text,
      remote: z.boolean().nullish(),
      hybrid: z.boolean().nullish(),
      on_site: z.boolean().nullish(),
      locations,
      city: text,
      country: text,
      country_code: text,
      salary: z.object({ currency: text, period: text, min: money, max: money }).nullish(),
    }),
  ),
})

function addLocations(
  job: RawJob,
  entries: z.infer<typeof locations>,
  fallback: z.infer<typeof location>,
) {
  const places = new Set(job.location?.split('; ').filter(Boolean))
  const countries = new Set(job.countries)
  for (const loc of entries?.length ? entries : [fallback]) {
    if (loc.hidden) continue
    const country = loc.countryCode || loc.country_code || loc.country
    if (country) countries.add(country)
    const label = [loc.city, loc.country || country, loc.note].filter(Boolean).join(', ')
    if (label) places.add(label)
  }
  job.countries = [...countries]
  job.location = [...places].join('; ')
}

function parseWorkable(payload: unknown, company: string) {
  const positions = new Map<string, RawJob>()
  for (const item of widget.parse(payload).jobs) {
    // The widget repeats a posting for each eligible location with the same shortcode.
    const job = positions.get(item.shortcode) ?? {
      externalId: item.shortcode,
      title: item.title,
      company,
      url: item.url,
      description: item.description || '',
      employment: item.employment_type || undefined,
      category: item.department || undefined,
      postedAt: item.published_on || undefined,
      workplace: item.telecommuting && !/\bhybrid\b/i.test(item.title) ? 'Remote' : undefined,
    }
    addLocations(job, item.locations, item)
    positions.set(item.shortcode, job)
  }
  return [...positions.values()]
}

// Recruitee uses e.g. "2026-12-03 07:31:44 UTC" for public timestamps.
const date = (value: string | null | undefined) =>
  value?.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC$/, '$1T$2Z')
function parseRecruitee(payload: unknown, company: string) {
  const jobs: RawJob[] = []
  for (const item of offers.parse(payload).offers) {
    if (item.status !== 'published') continue
    const pay = item.salary
    const job: RawJob = {
      externalId: String(item.id),
      company,
      title: item.title,
      url: item.careers_url,
      description: [item.description, item.requirements].filter(Boolean).join('\n\n'),
      category: item.department || undefined,
      employment: item.employment_type_code || undefined,
      postedAt: date(item.published_at),
      expiresAt: date(item.close_at),
      workplace:
        item.hybrid || (item.remote && item.on_site)
          ? 'Hybrid'
          : item.remote
            ? 'Remote'
            : item.on_site
              ? 'On-site'
              : undefined,
      salary:
        pay?.currency && pay.min != null && pay.max != null
          ? [pay.currency, pay.min + '–' + pay.max, pay.period].filter(Boolean).join(' ')
          : undefined,
    }
    addLocations(job, item.locations, item)
    jobs.push(job)
  }
  return jobs
}

function partner(provider: 'workable' | 'recruitee', slug: string, name: string): Source {
  const workable = provider === 'workable'
  const homepage = workable
    ? 'https://apply.workable.com/' + slug + '/'
    : 'https://' + slug + '.recruitee.com/'
  const url = workable
    ? 'https://apply.workable.com/api/v1/widget/accounts/' + slug + '?details=true'
    : homepage + 'api/offers/'
  // Neither public payload supplies a total to guard against truncated snapshots.
  return {
    id: provider + '-' + slug,
    name,
    homepage,
    intervalHours: 12,
    fetch: async () => (workable ? parseWorkable : parseRecruitee)(await getJSON(url), name),
  }
}

export const partners: Source[] = [
  partner('workable', 'supportyourapp', 'SupportYourApp'),
  partner('recruitee', 'mailerlite', 'MailerLite'),
  partner('workable', 'learnlight', 'Learnlight'),
  partner('recruitee', 'crazygames', 'CrazyGames'),
  partner('workable', 'remofirst', 'RemoFirst'),
  partner('recruitee', 'bunq', 'bunq'),
  partner('workable', 'trinetix', 'Trinetix'),
  partner('recruitee', 'spreadgroup', 'Spread Group'),
  partner('workable', 'euromonitor', 'Euromonitor'),
  partner('recruitee', 'northwave', 'Northwave Cyber Security'),
  partner('workable', 'payabl', 'payabl.'),
  partner('recruitee', 'channable', 'Channable'),
  partner('workable', 'cloudfactory', 'CloudFactory'),
  partner('workable', 'whizz', 'Whizz'),
  partner('workable', 'pavago', 'Pavago'),
]
