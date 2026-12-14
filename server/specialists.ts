import { json, list, rss, rssFields, str, type Row } from './boards.ts'
import type { Source } from './types.ts'

// All are rolling public windows. Skip old rows so frozen RSS feeds cannot
// continually renew stale listings. Leave explicit expiry handling to Orbilark.
function recent(source: Source): Source {
  return {
    ...source,
    async fetch() {
      const cutoff = Date.now() - 45 * 86400000
      return (await source.fetch()).filter((job) => Date.parse(job.postedAt || '') >= cutoff)
    },
  }
}

function roleAndCompany(row: Row, separator = ' at ') {
  const value = str(row.title)
  const split = value.lastIndexOf(separator)
  return {
    title: split < 0 ? '' : value.slice(0, split).trim(),
    company: split < 0 ? '' : value.slice(split + separator.length).trim(),
  }
}

// These feeds publish a mix of English text and UTF-8 bytes re-encoded as
// Latin-1. Retain the original when a lossless conversion isn't possible.
function fixText(value: string) {
  if (!/[âÃÂ]/.test(value) || /[^\u0000-\u00ff]/.test(value)) return value
  const decoded = Buffer.from(value, 'latin1').toString('utf8')
  return decoded.includes('\ufffd') ? value : decoded
}

function regional(id: string, country: string, homepage: string): Source {
  const fetch = rss(homepage + 'jobsxml.xml', (row) => {
    const { title, company } = roleAndCompany(row)
    return {
      ...rssFields(row),
      title: fixText(title),
      company: fixText(company),
      description: fixText(str(row.description)),
      category: str(row.industry),
      location: country,
    }
  })
  return {
    id,
    name: 'MyJobMag ' + country,
    homepage,
    intervalHours: 12,
    async fetch() {
      // A roundup of multiple vacancies cannot be treated as a single opening.
      return (await fetch()).filter(
        (j) =>
          !/(?:^|\s)(?:jobs|careers|vacancies|positions|opportunities|recruitment|openings|internships)$/i.test(
            j.title,
          ),
      )
    },
  }
}
export const specialists: Source[] = [
  {
    id: 'workingnomads',
    name: 'Working Nomads',
    homepage: 'https://www.workingnomads.com/',
    intervalHours: 12,
    fetch: json('https://www.workingnomads.com/api/exposed_jobs/', null, (row) => ({
      externalId: str(row.url),
      url: str(row.url),
      title: str(row.title),
      company: str(row.company_name),
      description: str(row.description),
      category: str(row.category_name),
      location: str(row.location),
      workplace: 'Remote',
      tags: str(row.tags).split(',').map(str).filter(Boolean),
      postedAt: str(row.pub_date),
    })),
  },
  {
    id: 'jobspresso',
    name: 'Jobspresso',
    homepage: 'https://jobspresso.co/',
    intervalHours: 6,
    fetch: rss('https://jobspresso.co/feed/?post_type=job_listing', (row) => {
      const [company, place = ''] = str(row['dc:creator']).split(/<br\s*\/?>/i)
      return {
        ...rssFields(row),
        title: str(row.title),
        company,
        location: place.replace(/^\s*⚲?(?:&nbsp;|\s)*/, ''),
        description: str(row['content:encoded']) || str(row.description),
        workplace: 'Remote',
      }
    }),
  },
  {
    id: 'nodesk',
    name: 'NoDesk',
    homepage: 'https://nodesk.co/remote-jobs/',
    intervalHours: 6,
    fetch: rss('https://nodesk.co/remote-jobs/index.xml', (row) => ({
      ...rssFields(row),
      ...roleAndCompany(row),
      workplace: 'Remote',
    })),
  },
  {
    id: 'remotojob',
    name: 'RemotoJob',
    homepage: 'https://remotojob.com/',
    intervalHours: 6,
    fetch: rss('https://remotojob.com/feed/', (row) => {
      const description = str(row['content:encoded'])
      const intro = description.match(
        /<p><strong>([^<]+)<\/strong> busca <strong>[^<]+<\/strong> para trabajar en remoto\s*\(([^<]{1,500}?)\)\./i,
      )
      return {
        ...rssFields(row),
        description,
        title: str(row.title),
        company: intro?.[1] || '',
        location: intro?.[2],
        workplace: 'Remote',
      }
    }),
  },
  {
    id: 'djangojobs',
    name: 'DjangoJobs',
    homepage: 'https://djangojobs.net/',
    intervalHours: 6,
    fetch: rss('https://djangojobs.net/jobs/feed/', (row) => {
      const company = str(row['job:company'])
      const title = str(row.title)
      const location = str(row['job:location'])
      return {
        ...rssFields(row),
        title: title.endsWith(' at ' + company) ? title.slice(0, -company.length - 4) : title,
        company,
        workplace: str(row['job:work_mode']),
        employment: str(row['job:employment_type']),
        location: location === 'Location not specified' ? '' : location,
        tags: list(row.category),
      }
    }),
  },
  {
    id: 'cryptocurrencyjobs',
    name: 'Cryptocurrency Jobs',
    homepage: 'https://cryptocurrencyjobs.co/',
    intervalHours: 12,
    fetch: rss('https://cryptocurrencyjobs.co/index.xml', (row) => {
      const body = str(row.description)
      // Some jobs offer an office option or restrict remote work to specific countries.
      const location = /no geographical restrictions/i.test(body)
        ? 'Worldwide'
        : body.match(/(?:based in|remotely anywhere in) (?:the )?([^.!]+)[.!]?$/i)?.[1]
      return {
        ...rssFields(row),
        ...roleAndCompany(row),
        workplace: /\bremote(?:ly)?\b/i.test(body) ? 'Remote' : '',
        employment: body.match(/\b(?:full-time|part-time|contract|internship)\b/i)?.[0],
        location,
      }
    }),
  },
  {
    id: 'berlinstartupjobs',
    name: 'Berlin Startup Jobs',
    homepage: 'https://berlinstartupjobs.com/',
    intervalHours: 12,
    fetch: rss('https://berlinstartupjobs.com/feed/', (row) => {
      const [category, ...tags] = list(row.category)
      return {
        ...rssFields(row),
        ...roleAndCompany(row, ' // '),
        location: 'Berlin, Germany',
        category,
        tags,
      }
    }),
  },
  regional('myjobmag-ke', 'Kenya', 'https://www.myjobmag.co.ke/'),
  regional('myjobmag-ng', 'Nigeria', 'https://www.myjobmag.com/'),
  regional('myjobmag-za', 'South Africa', 'https://www.myjobmag.co.za/'),
].map(recent)
