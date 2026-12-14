import { rss, rssFields, str } from './boards.ts'
import { employer } from './employers.ts'
import { normalize } from './normalize.ts'
import type { Source } from './types.ts'

// Large multi-discipline boards can put hundreds of unrelated on-site roles in
// Discover. Retain the analytic and research titles plus every remote opening.
// The scope is fixed per board, independent of how many jobs it currently has.
const specialistTitle =
  /\b(?:ai|agi|genai|ml|nlp|mlops|llm\w*|data|database\w*|analytics?|analysts?|intelligence|deep learning|research\w*|machine learning|bioinformatics|bi|algorithm\w*|quantitat\w*|machine vision|statistic\w*|scientists?|economist\w*|evaluation\w*|evals?|inference|applied science|computer vision|robotic\w*|forecasting|neural|prompt|insights?|predictive|experimentation|decision science|econometrics?|modeling|modelling|analys[ie]s|reinforcement learning|alignment|données|datos|analista|analyse|analytik|daten\w*)\b/i

function focused(...args: Parameters<typeof employer>): Source {
  const board = employer(...args)
  return {
    ...board,
    // These are filtered results. Only the unfiltered boards can retire jobs
    // by absence from a complete snapshot.
    complete: false,
    allowEmpty: true,
    async fetch() {
      const jobs = await board.fetch()
      if (!jobs.length) throw Error('Empty or incomplete job data')
      return jobs.filter((job) => {
        if (specialistTitle.test(job.title)) return true
        const normalized = normalize(job)
        if (!normalized) throw Error('Empty or incomplete job data')
        return normalized.workplace === 'Remote'
      })
    },
  }
}

const germany = 'https://www.datacareer.de/'
const readDataCareer = rss(germany + 'feeds/rss.xml', (row) => {
  const fields = rssFields(row)
  const id = /^https:\/\/www\.datacareer\.de\/job\/(\d+)\//.exec(fields.url)?.[1]
  const company = str(row['dc:creator'])
  // Only trust the location prefix when the next line repeats the issuer.
  const [place, employer, ...body] = fields.description.split(/\r?\n/).map((s) => s.trim())
  const hasLocation = !!company && employer === company
  return {
    ...fields,
    externalId: id || '',
    title: str(row.title),
    company,
    location: hasLocation ? place : '',
    description: hasLocation ? body.join('\n') : fields.description,
  }
})

export const dataFeeds: Source[] = [
  {
    id: 'datacareer-de',
    name: 'DataCareer Germany',
    homepage: germany,
    intervalHours: 12,
    async fetch() {
      const now = Date.now()
      return (await readDataCareer()).filter((row) => {
        const age = now - Date.parse(row.postedAt || '')
        return age >= 0 && age < 45 * 86400000
      })
    },
  },
  // Interleave platforms to share the request budget with existing employers.
  focused('ashby', 'openai', 'OpenAI'),
  focused('greenhouse', 'anthropic', 'Anthropic'),
  employer('lever', 'metabase', 'Metabase'),
  employer('ashby', 'clickhouse', 'ClickHouse'),
  focused('greenhouse', 'databricks', 'Databricks'),
  focused('lever', 'palantir', 'Palantir'),
  employer('ashby', 'mistral.ai', 'Mistral AI'),
  employer('greenhouse', 'upstart', 'Upstart'),
  employer('lever', 'incorta', 'Incorta'),
  focused('ashby', 'snowflake', 'Snowflake'),
  employer('greenhouse', 'sigmacomputing', 'Sigma Computing'),
  employer('ashby', 'amplitude', 'Amplitude'),
  employer('greenhouse', 'fivetran', 'Fivetran'),
  employer('ashby', 'hex', 'Hex'),
  employer('greenhouse', 'scaleai', 'Scale AI'),
  employer('ashby', 'Lightdash', 'Lightdash'),
  focused('greenhouse', 'elastic', 'Elastic'),
  employer('ashby', 'datafold', 'Datafold'),
  focused('greenhouse', 'waymo', 'Waymo'),
  employer('ashby', 'Perplexity', 'Perplexity'),
  employer('greenhouse', 'togetherai', 'Together AI'),
  employer('ashby', 'runpod', 'Runpod'),
  employer('greenhouse', 'labelbox', 'Labelbox'),
  employer('ashby', 'webAI', 'webAI'),
  focused('greenhouse', 'mongodb', 'MongoDB'),
  employer('ashby', 'baseten', 'Baseten'),
  focused('greenhouse', 'cloudflare', 'Cloudflare'),
  employer('ashby', 'fieldguide', 'Fieldguide'),
  employer('greenhouse', 'pingcap', 'PingCAP'),
  employer('ashby', 'parloa', 'Parloa'),
  employer('greenhouse', 'mavenclinic', 'Maven Clinic'),
  employer('ashby', 'worldlabs', 'World Labs'),
  focused('greenhouse', 'lyft', 'Lyft'),
  employer('ashby', 'WRITER', 'Writer'),
  focused('greenhouse', 'thetradedesk', 'The Trade Desk'),
  employer('ashby', 'modal', 'Modal'),
  focused('greenhouse', 'roku', 'Roku'),
  employer('ashby', 'MotherDuck', 'MotherDuck'),
  focused('greenhouse', 'okta', 'Okta'),
  employer('ashby', 'Distyl', 'Distyl AI'),
  employer('greenhouse', 'duolingo', 'Duolingo'),
  employer('ashby', 'DeepL', 'DeepL'),
  focused('greenhouse', 'asana', 'Asana'),
  employer('ashby', 'deepjudge', 'DeepJudge'),
  {
    ...employer('greenhouse', 'stabilityai', 'Stability AI'),
    homepage: 'https://job-boards.eu.greenhouse.io/stabilityai',
  },
  employer('ashby', 'hedra', 'Hedra'),
  employer('greenhouse', 'yext', 'Yext'),
  employer('ashby', 'openart', 'OpenArt'),
  employer('greenhouse', 'coursera', 'Coursera'),
  employer('ashby', 'anyscale', 'Anyscale'),
  employer('ashby', 'cartesia', 'Cartesia'),
  employer('ashby', 'cribl', 'Cribl'),
  employer('ashby', 'datalab', 'Datalab'),
  employer('ashby', 'decagon', 'Decagon'),
  employer('ashby', 'hightouch', 'Hightouch'),
  employer('ashby', 'mercor', 'Mercor'),
  employer('ashby', 'pinecone', 'Pinecone'),
  employer('ashby', 'poolside', 'Poolside'),
  employer('ashby', 'prefect', 'Prefect'),
  employer('ashby', 'synthesia', 'Synthesia'),
  employer('ashby', 'weaviate', 'Weaviate'),
]
