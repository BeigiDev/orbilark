import { z } from 'zod'
import { getJSON } from './http.ts'
import type { RawJob, Source } from './types.ts'

// Each response is a full board snapshot. Fail on malformed required fields so
// the sync engine won't close healthy listings because of a partial parse.
const optionalText = z.string().nullish()
const requiredText = z.string().trim().min(1)
const address = z.object({ addressCountry: optionalText }).nullish()
const ashbyBoard = z.object({
  jobs: z.array(
    z.object({
      id: optionalText,
      title: requiredText,
      isListed: z.boolean(),
      jobUrl: requiredText,
      descriptionPlain: optionalText,
      descriptionHtml: optionalText,
      publishedAt: optionalText,
      workplaceType: optionalText,
      employmentType: optionalText,
      department: optionalText,
      team: optionalText,
      location: optionalText,
      address: z.object({ postalAddress: address }).nullish(),
      secondaryLocations: z.array(z.object({ location: optionalText, address })).nullish(),
      shouldDisplayCompensationOnJobPostings: z.boolean().nullish(),
      compensation: z.object({ scrapeableCompensationSalarySummary: optionalText }).nullish(),
    }),
  ),
})

function workplace(value?: string | null) {
  switch (value?.toLowerCase()) {
    case 'remote':
      return 'Remote'
    case 'hybrid':
      return 'Hybrid'
    case 'onsite':
    case 'on-site':
      return 'On-site'
  }
}

function unique(values: (string | null | undefined)[]) {
  return [...new Set(values.map((value) => value?.trim() || '').filter(Boolean))]
}

function parseAshby(payload: unknown, company: string): RawJob[] {
  return ashbyBoard
    .parse(payload)
    .jobs.filter((job) => job.isListed)
    .map((job) => {
      const secondary = job.secondaryLocations ?? []
      const places = unique([job.location, ...secondary.map((x) => x.location)])
      const regions = unique([
        job.address?.postalAddress?.addressCountry,
        ...secondary.map((x) => x.address?.addressCountry),
      ])
      // Some boards publish qualifiers like "US | EU" only in the address.
      if (places.every((place) => /^remote$/i.test(place))) places.push(...regions)
      return {
        externalId: job.id || job.jobUrl,
        company,
        title: job.title,
        url: job.jobUrl,
        description: job.descriptionPlain || job.descriptionHtml || '',
        postedAt: job.publishedAt ?? undefined,
        // Ashby sets isRemote=true for hybrid jobs as well.
        workplace: workplace(job.workplaceType),
        employment: job.employmentType ?? undefined,
        category: job.team || job.department || undefined,
        location: places.join('; '),
        countries: unique(regions.flatMap((region) => region.split(/\s*[|;,]\s*/))),
        salary:
          job.shouldDisplayCompensationOnJobPostings === false
            ? undefined
            : (job.compensation?.scrapeableCompensationSalarySummary ?? undefined),
      }
    })
}

const greenhouseBoard = z.object({
  meta: z.object({ total: z.number() }).optional(),
  jobs: z.array(
    z.object({
      id: z.number(),
      internal_job_id: z.number().nullable(),
      title: requiredText,
      absolute_url: requiredText,
      content: optionalText,
      first_published: optionalText,
      application_deadline: optionalText,
      departments: z.array(z.object({ name: optionalText })).nullish(),
      location: z.object({ name: optionalText }).nullish(),
    }),
  ),
})

function parseGreenhouse(payload: unknown, company: string): RawJob[] {
  const { jobs, meta } = greenhouseBoard.parse(payload)
  if (meta && jobs.length !== meta.total) throw new Error('Incomplete Greenhouse job list')
  // A null internal ID denotes an evergreen prospect form, not a vacancy.
  return jobs
    .filter((job) => job.internal_job_id !== null)
    .map((job) => ({
      externalId: String(job.id),
      company,
      title: job.title,
      url: job.absolute_url,
      description: job.content ?? '',
      location: job.location?.name ?? undefined,
      category: job.departments?.[0]?.name ?? undefined,
      postedAt: job.first_published ?? undefined,
      expiresAt: job.application_deadline ?? undefined,
    }))
}

const leverBoard = z.array(
  z.object({
    id: requiredText,
    text: requiredText,
    hostedUrl: requiredText,
    descriptionPlain: optionalText,
    description: optionalText,
    lists: z.array(z.object({ text: optionalText, content: optionalText })).nullish(),
    additionalPlain: optionalText,
    country: optionalText,
    workplaceType: optionalText,
    createdAt: z.number().nullish(),
    categories: z.object({
      location: optionalText,
      allLocations: z.array(z.string()).nullish(),
      commitment: optionalText,
      team: optionalText,
      department: optionalText,
    }),
    salaryRange: z
      .object({
        min: z.number().nullish(),
        max: z.number().nullish(),
        currency: optionalText,
        interval: optionalText,
      })
      .nullish(),
  }),
)

function parseLever(payload: unknown, company: string): RawJob[] {
  return leverBoard.parse(payload).map((job) => {
    const { categories, salaryRange: pay } = job
    const details = job.lists?.flatMap((list) => [list.text, list.content]) ?? []
    return {
      externalId: job.id,
      company,
      title: job.text,
      url: job.hostedUrl,
      description: [job.descriptionPlain || job.description, ...details, job.additionalPlain]
        .filter(Boolean)
        .join('\n\n'),
      location: unique([categories.location, ...(categories.allLocations ?? [])]).join('; '),
      countries: job.country ? [job.country] : [],
      category: categories.team || categories.department || undefined,
      workplace: workplace(job.workplaceType),
      employment: categories.commitment ?? undefined,
      postedAt: job.createdAt ? new Date(job.createdAt).toISOString() : undefined,
      salary:
        pay?.min != null && pay.max != null && pay.currency
          ? [
              pay.currency,
              pay.min.toLocaleString('en-US') + '–' + pay.max.toLocaleString('en-US'),
              pay.interval,
            ]
              .filter(Boolean)
              .join(' ')
          : undefined,
    }
  })
}

const platforms = {
  ashby: {
    homepage: 'https://jobs.ashbyhq.com/',
    endpoint: (slug: string) =>
      `https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`,
    parse: parseAshby,
  },
  greenhouse: {
    homepage: 'https://job-boards.greenhouse.io/',
    endpoint: (slug: string) => `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`,
    parse: parseGreenhouse,
  },
  lever: {
    homepage: 'https://jobs.lever.co/',
    endpoint: (slug: string) => `https://api.lever.co/v0/postings/${slug}?mode=json`,
    parse: parseLever,
  },
}

// Public ATS feeds can include evergreen sign-up forms alongside real positions.
const prospect =
  /\b(?:talent (?:community|network|pool)|(?:general|spontaneous|open|speculative) application|future opportunities|expression of interest)\b/i

export function employer(platform: keyof typeof platforms, slug: string, company: string): Source {
  const { homepage, endpoint, parse } = platforms[platform]
  return {
    id: `${platform}-${slug.toLowerCase()}`,
    name: company,
    homepage:
      platform === 'greenhouse' && ['moniepoint', 'invisibletech'].includes(slug)
        ? 'https://job-boards.eu.greenhouse.io/' + slug
        : homepage + slug,
    complete: true,
    intervalHours: 12,
    fetch: async () =>
      parse(await getJSON(endpoint(slug)), company).filter((job) => !prospect.test(job.title)),
  }
}

export const employers: Source[] = [
  employer('ashby', 'linear', 'Linear'),
  employer('greenhouse', 'grafanalabs', 'Grafana Labs'),
  employer('lever', 'jumpcloud', 'JumpCloud'),
  employer('ashby', 'posthog', 'PostHog'),
  employer('greenhouse', 'gitlab', 'GitLab'),
  employer('lever', 'ciandt', 'CI&T'),
  employer('ashby', 'n8n', 'n8n'),
  employer('greenhouse', 'canonical', 'Canonical'),
  employer('lever', 'saviynt', 'Saviynt'),
  employer('ashby', 'supabase', 'Supabase'),
  employer('greenhouse', 'wikimedia', 'Wikimedia Foundation'),
  employer('lever', 'oowlish', 'Oowlish'),
  employer('ashby', 'notion', 'Notion'),
  employer('greenhouse', 'monzo', 'Monzo'),
  employer('ashby', 'ElevenLabs', 'ElevenLabs'),
  employer('greenhouse', 'vercel', 'Vercel'),
  employer('ashby', 'zapier', 'Zapier'),
  employer('ashby', 'ashby', 'Ashby'),
  employer('greenhouse', 'stripe', 'Stripe'),
  employer('ashby', 'render', 'Render'),
  employer('ashby', 'railway', 'Railway'),
  employer('lever', 'veeva', 'Veeva Systems'),

  // Interleave platforms so a refresh doesn't start with a long run on one host.
  employer('ashby', '1password', '1Password'),
  employer('greenhouse', 'affirm', 'Affirm'),
  employer('lever', '360learning', '360Learning'),
  employer('ashby', 'airbyte', 'Airbyte'),
  employer('greenhouse', 'airbnb', 'Airbnb'),
  employer('lever', 'airalo', 'Airalo'),
  employer('ashby', 'atticus', 'Atticus'),
  employer('greenhouse', 'algolia', 'Algolia'),
  employer('lever', 'bounteous', 'Bounteous'),
  employer('ashby', 'attio', 'Attio'),
  employer('greenhouse', 'brave', 'Brave'),
  employer('lever', 'businesswire', 'Business Wire'),
  employer('ashby', 'buffer', 'Buffer'),
  employer('greenhouse', 'buildkite', 'Buildkite'),
  employer('lever', 'contentsquare', 'Contentsquare'),
  employer('ashby', 'clerk', 'Clerk'),
  employer('greenhouse', 'circleci', 'CircleCI'),
  employer('lever', 'kinsta', 'Kinsta'),
  employer('ashby', 'coder', 'Coder'),
  employer('greenhouse', 'cloverhealth', 'Clover Health'),
  employer('lever', 'moonpay', 'MoonPay'),
  employer('ashby', 'cohere', 'Cohere'),
  employer('greenhouse', 'coinbase', 'Coinbase'),
  employer('lever', 'openx', 'OpenX'),
  employer('ashby', 'contra', 'Contra'),
  employer('greenhouse', 'datacamp', 'DataCamp'),
  employer('lever', 'teamsnap', 'TeamSnap'),
  employer('ashby', 'deepgram', 'Deepgram'),
  employer('greenhouse', 'datadog', 'Datadog'),
  employer('lever', 'toptal', 'Toptal'),
  employer('ashby', 'docker', 'Docker'),
  employer('greenhouse', 'dataiku', 'Dataiku'),
  employer('ashby', 'docplanner', 'Docplanner'),
  employer('greenhouse', 'discord', 'Discord'),
  employer('ashby', 'kraken.com', 'Kraken'),
  employer('greenhouse', 'dropbox', 'Dropbox'),
  employer('ashby', 'langchain', 'LangChain'),
  employer('greenhouse', 'geotab', 'Geotab'),
  employer('ashby', 'lemlist', 'lemlist'),
  employer('greenhouse', 'gofundme', 'GoFundMe'),
  employer('ashby', 'livekit', 'LiveKit'),
  employer('greenhouse', 'hackerrank', 'HackerRank'),
  employer('ashby', 'localstack', 'LocalStack'),
  employer('greenhouse', 'instacart', 'Instacart'),
  employer('ashby', 'openrouter', 'OpenRouter'),
  employer('greenhouse', 'invisibletech', 'Invisible Technologies'),
  employer('ashby', 'oyster', 'Oyster'),
  employer('greenhouse', 'jamf', 'Jamf'),
  employer('ashby', 'phantom', 'Phantom'),
  employer('greenhouse', 'khanacademy', 'Khan Academy'),
  employer('ashby', 'polar', 'Polar'),
  employer('greenhouse', 'launchdarkly', 'LaunchDarkly'),
  employer('ashby', 'pylon', 'Pylon'),
  employer('greenhouse', 'life360', 'Life360'),
  employer('ashby', 'quora', 'Quora'),
  employer('greenhouse', 'modernhealth', 'Modern Health'),
  employer('ashby', 'resend', 'Resend'),
  employer('greenhouse', 'moniepoint', 'Moniepoint'),
  employer('ashby', 'revenuecat', 'RevenueCat'),
  employer('greenhouse', 'mozilla', 'Mozilla'),
  employer('ashby', 'sanity', 'Sanity'),
  employer('greenhouse', 'netlify', 'Netlify'),
  employer('ashby', 'semgrep', 'Semgrep'),
  employer('greenhouse', 'openzeppelin', 'OpenZeppelin'),
  employer('ashby', 'turbopuffer', 'Turbopuffer'),
  employer('greenhouse', 'pagerduty', 'PagerDuty'),
  employer('ashby', 'vanta', 'Vanta'),
  employer('greenhouse', 'pathai', 'PathAI'),
  employer('ashby', 'webflow', 'Webflow'),
  employer('greenhouse', 'pinterest', 'Pinterest'),
  employer('greenhouse', 'planetlabs', 'Planet Labs'),
  employer('greenhouse', 'reddit', 'Reddit'),
  employer('greenhouse', 'samsara', 'Samsara'),
  employer('greenhouse', 'sidecarhealth', 'Sidecar Health'),
  employer('greenhouse', 'smartsheet', 'Smartsheet'),
  employer('greenhouse', 'sourcegraph91', 'Sourcegraph'),
  employer('greenhouse', 'twilio', 'Twilio'),
  employer('greenhouse', 'typeform', 'Typeform'),
  employer('greenhouse', 'veriff', 'Veriff'),
  employer('greenhouse', 'zocdoc', 'Zocdoc'),
]
