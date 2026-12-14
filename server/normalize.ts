import { detectAll } from 'tinyld'
import { contacts } from '../shared/verticals.ts'
import { isIP } from 'node:net'
import { decode } from 'html-entities'
import { compile } from 'html-to-text'
import iso from 'i18n-iso-countries'
import type { RawJob, NormalizedJob } from './types.ts'

const stripHTML = compile({
  wordwrap: false,
  limits: { maxDepth: 50, maxChildNodes: 5000 },
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'img', format: 'skip' },
    { selector: 'ul', options: { itemPrefix: '• ' } },
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((selector) => ({
      selector,
      options: { uppercase: false },
    })),
  ],
})

/** Some feeds wrap escaped HTML inside another element. Keep decoding bounded. */
function plain(value: string | undefined, limit: number, multiline = false): string {
  if (typeof value !== 'string') return ''
  let text = value.slice(0, Math.max(limit * 4, 1024))
  const markup = /<\/?[a-z][\w-]*(?:\s+[^<>]*|\/?)>/i
  for (let pass = 0; pass < 3; pass++) {
    const next = markup.test(text) ? stripHTML(text) : decode(text)
    if (text === next) break
    text = next
  }
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
  return (
    multiline
      ? text
          .replace(/\r\n?/g, '\n')
          .replace(/[^\S\n]+/g, ' ')
          .replace(/ *\n */g, '\n')
          .replace(/\n{3,}/g, '\n\n')
      : text.replace(/\s+/g, ' ')
  )
    .trim()
    .slice(0, limit)
}

function externalURL(value?: string) {
  if (!value || value.length > 8192 || !/^https?:\/\//i.test(value)) return ''
  const url = URL.parse(value)
  if (!url || url.username || url.password) return ''
  const host = url.hostname.replace(/\.$/, '')
  if (
    !host.includes('.') ||
    isIP(host) ||
    host.startsWith('[') ||
    /\.(?:localhost|local|internal)$/i.test(host)
  )
    return ''
  return url.href
}

function timestamp(value?: string) {
  if (typeof value !== 'string' || value.length > 128) return ''
  let input = value.trim()
  // Treat unzoned feed times as UTC for reproducible imports across hosts.
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(input)) input += 'Z'
  const ms = /^\d{10}(?:\d{3})?$/.test(input)
    ? Number(input) * (input.length === 10 ? 1000 : 1)
    : /\b[12]\d{3}\b/.test(input)
      ? Date.parse(input)
      : NaN
  return Number.isFinite(ms) ? new Date(ms).toISOString() : ''
}

const escapeRE = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
const names = new Intl.DisplayNames(['en'], { type: 'region', style: 'long' })
const aliases = new Map<string, string>()
for (const [code, values] of Object.entries(iso.getNames('en', { select: 'all' }))) {
  const name = names.of(code)!.replace(' SAR China', '')
  for (const value of [...values, name, code, iso.alpha2ToAlpha3(code)!]) {
    aliases.set(value.toLowerCase(), name)
  }
}
export const countryNames = [...new Set(aliases.values())].sort((a, b) => a.localeCompare(b, 'en'))
aliases.set('u.k.', 'United Kingdom')
aliases.set('türkiye', aliases.get('tr')!)
aliases.set('turkey', aliases.get('tr')!)
for (const [word, code] of Object.entries({
  deutschland: 'de',
  brasil: 'br',
  españa: 'es',
  méxico: 'mx',
  polska: 'pl',
  nederland: 'nl',
  england: 'gb',
  scotland: 'gb',
  wales: 'gb',
  'northern ireland': 'gb',
  schweiz: 'ch',
  suisse: 'ch',
}))
  aliases.set(word, aliases.get(code)!)
// In prose, arbitrary two-letter codes can mean a US state, a city, a time zone or a preposition.
const locationWords = [...aliases.keys()]
  .filter((word) => word.length > 3 || ['us', 'usa', 'uk', 'uae'].includes(word))
  .sort((a, b) => b.length - a.length)
const countryWords = new RegExp(
  '(?<![\\p{L}\\p{N}])(' + locationWords.map(escapeRE).join('|') + ')(?![\\p{L}\\p{N}])',
  'giu',
)

/** Use the same country names for search even before a local job has been indexed. */
export function countryMention(message: string) {
  const word = message.match(countryWords)?.[0]
  return word ? { word, name: aliases.get(word.toLowerCase())! } : undefined
}

function findCountries(explicit: string[], location: string) {
  const result = new Set<string>()
  for (const value of explicit) {
    const name = aliases.get(value.toLowerCase())
    if (name) result.add(name)
  }
  const included = location.split(/\b(?:except|exclud(?:ing|es)|outside|not (?:in|available))\b/i)[0]
  for (const match of included.matchAll(countryWords)) {
    const key = match[0].toLowerCase()
    if (key === 'georgia' && /(?:atlanta|united states|\busa?\b)/i.test(location)) continue
    if (key === 'us' && match[0] !== 'US') continue
    result.add(aliases.get(key)!)
  }
  return [...result]
}

// Specialist boards sometimes give every job a global location even when
// a specific post says "Designer (APAC)" or "Developer - US only".
function qualifiedLocation(location: string, title: string) {
  if (location && !globalPhrase.test(location) && !/^remote$/i.test(location)) return location
  const suffixes = title
    .split(/(?:\s+[-–—]\s+|[([|:])/)
    .slice(1)
    .map((s) => s.replace(/[\])]/g, '').trim())
  const regions =
    /\b(?:EMEA|APAC|LATAM|ANZ|EU|Europe|Asia|Americas?|Africa|Middle East|(?:East|West) Coast|UTC|GMT|[EPCMA][SD]T)\b/i
  const restrictions = suffixes.filter(
    (s) => regions.test(s) || findCountries([], s).length || /, [A-Z]{2}$/.test(s),
  )
  return restrictions.join(', ') || location
}

type Rules = [string, RegExp][]
function choose(rules: Rules, ...values: string[]) {
  for (const value of values) {
    const label = rules.find(([, re]) => re.test(value))?.[0]
    if (label) return label
  }
  return ''
}

const employmentRules: Rules = [
  ['Internship', /\b(?:intern(?:ship)?|apprentice(?:ship)?|co[- ]?op)\b/i],
  ['Freelance', /\bfreelanc(?:e|er|ing)\b/i],
  ['Contract', /\b(?:contract(?:or)?|fixed[- ]term|1099)\b/i],
  ['Temporary', /\btemp(?:orary)?\b/i],
  ['Volunteer', /\bvolunteer\b/i],
  ['Part-time', /\bpart[- ]?time\b/i],
  ['Full-time', /\bfull[- ]?time\b/i],
]
const levelRules: Rules = [
  ['Internship', /\b(?:intern(?:ship)?|apprentice(?:ship)?|co[- ]?op)\b/i],
  ['Executive', /\b(?:chief .{1,40} officer|president|[es]?vp|c[eftiompr]o)\b/i],
  ['Director', /\b(?:director|head of)\b/i],
  ['Lead', /\b(?:lead(?! generation)|principal|staff)\b/i],
  ['Senior', /\b(?:sr|senior)\b/i],
  ['Junior', /\b(?:jr|junior|entry[- ]level|(?:new )?grad(?:uate)?|early career)\b/i],
  ['Mid-level', /\b(?:mid(?:dle)?(?:[- ]level)?|intermediate)\b/i],
  ['Manager', /\bmanager\b/i],
]

// Match the role before the department, which can describe an entire organization.
const categoryRules: Rules = [
  ['Writing', /\b(?:copywrit\w*|writer|editor|translator|localization|proofreader|journalist)\b/i],
  [
    'People',
    /\b(?:human resources|hr|hrbp|talent|recruit\w*|people ops|people operations|people partner)\b/i,
  ],
  ['Legal', /\b(?:lawyer|legal|counsel|attorney|compliance|paralegal)\b/i],
  ['Healthcare', /\b(?:nurs\w*|physician|medical|clinical|therapist|healthcare)\b/i],
  ['Education', /\b(?:teach\w*|tutor|education|instructor|trainer|instructional design\w*)\b/i],
  [
    'Customer Success',
    /\b(?:(?:customer|client|member) (?:success|support|care|experience|service\w*)|support|help ?desk)\b/i,
  ],
  [
    'Design',
    /\b(?:design(?:er|ers)?|ux|ui|user research\w*|illustrat\w*|animator|artist|videographer)\b/i,
  ],
  [
    'Marketing',
    /\b(?:market(?:ing|er)|brand|growth|seo|sem|social media|communications|campaign\w*|public relations|community|advertising|content)\b/i,
  ],
  [
    'Product',
    /\bproduct(?:s| owner| manage\w*| lead| ops| operations| strategist| analyst)?\b(?! (?:engineer|developer|security))/i,
  ],
  [
    'Sales',
    /\b(?:sales|account (?:executive|manager|director)|sdr|bdr|business development|partnerships|go.to.market|gtm)\b/i,
  ],
  ['Security', /\b(?:security|cyber\w*|infosec|devsecops|penetration test\w*)\b/i],
  [
    'Data & AI',
    /\b(?:data(?:base)?|analyt\w*|business intelligence|machine learning|ai|ml|llm|research scientist|statistician|mlops)\b/i,
  ],
  [
    'Finance',
    /\b(?:financ\w*|tax|account(?:ant|ing)|controller|treasury|payroll|auditor|banking|fp&a)\b/i,
  ],
  [
    'Engineering',
    /\b(?:engineer\w*|devops|sre|develop(?:er|ers|ment)|programmer|software|tech(?:nical)? lead|infrastructure|qa|quality assurance|tester|architect|back[- ]?end|front[- ]?end|full[- ]?stack|sysadmin|it)\b/i,
  ],
  [
    'Operations',
    /\b(?:ops|operations|administrat\w*|coordinator|assistant|project|program|supply chain|logistics|procurement|facilities|office manager|strategy|business analyst|chief of staff)\b/i,
  ],
]

const workRules: Rules = [
  ['Hybrid', /\b(?:hybride?|híbrido|partially remote)\b/i],
  ['On-site', /\b(?:on[- ]?site|in[- ]office|office[- ]based|presencial)\b/i],
  [
    'Remote',
    /\b(?:remote(?:ly)?|remot[oa]|télétravail|telecommut\w*|home[- ]?(?:based|office)|work[- ]from[- ](?:home|anywhere|everywhere)|wfh|wfa|wfe)\b/i,
  ],
]
const globalPhrase =
  /\b(?:world[- ]?wide|anywhere(?: in the world)?|everywhere|all countries|any country|global|wfa|wfe)\b/i
const arrangement =
  /\b(?:remote|fully|100|home[- ]based|work[- ]from|based|location|wfh)\b|[\s%(),:|/–—-]/gi

// Some boards label a job worldwide while the employer states a narrower condition.
// Avoid inferring countries from pay bands, office locations or benefits in prose.
function mentionsRestriction(description: string) {
  // A board's worldwide flag can conflict with the employer's actual hiring area.
  return [
    /\b(?:must (?:currently )?(?:reside|live) in|must be (?:a )?(?:resident|citizen) of|only open to (?:candidates|applicants) in)\b/i,
    /(?:^|\n)\s*(?:u\.?s\.?a?|u\.?k|united states|canada|europe|emea|apac|latam|latin america|india|australia|european union|eu)[ .-]+(?:based )?(?:applicants|candidates|residents) only\b(?!\s*[$£€])/i,
    /\b(?:engineers?|developers?|designers?|applicants?|candidates?) \((?:U\.?S\.?A?|UK|EU|EMEA|APAC|LATAM) only\)/i,
    /(?:^|\n)\s*(?:location|eligibility)\s*:\s*(?:fully )?(?:remote[\s(,|–—-]*)?(?:the )?(?:u\.?s\.?a?|uk|united states|canada|europe|emea|apac|latam|latin america|india|australia|eu)\b/i,
    /\bmust (?:be (?:legally )?authori[zs]ed to work in|have (?:the )?right to work in|be (?:an? )?(?:u\.?s\.?|american|british|canadian) citizen)/i,
    /\b(?:only (?:hiring in|consider candidates based in)|(?:you must be|you need to be|must be|this role is remote,|this role will be|open to candidates|looking for candidates) (?:based|located)(?: remotely)? in)\b/i,
    /(?:^|[\n•.])\s*(?:based|located) in (?:the )?(?:u\.?s\.?a?|united states|canada|eu|emea|apac|uk)\b/im,
    /\b(?:working hours must overlap|you must have .{0,30}overlap|hours of overlap required)\b/i,
  ].some((rule) => rule.test(description))
}

function workplace(
  mode: string,
  location: string,
  title: string,
  description: string,
  countries: string[],
) {
  const label = choose(workRules, mode, location, title)
  // An unqualified remote location is insufficient evidence of worldwide access.
  const scope = location.replace(arrangement, '')
  const worldwide =
    !countries.length &&
    (!scope
      ? /\b(?:work from (?:anywhere|everywhere)|wfa|wfe)\b/i.test(title)
      : globalPhrase.test(location) && !location.replace(globalPhrase, '').replace(arrangement, ''))
  const value =
    label ||
    (worldwide ||
    /\b(?:this (?:role|position|job) is (?:fully |100% )?remote|100% remote (?:role|position|job))\b/i.test(
      description,
    )
      ? 'Remote'
      : 'Unspecified')
  // Keep the publisher's worldwide tag searchable, even when the body
  // suggests a narrower hiring area. Surface the conflict alongside it.
  const restricted = worldwide && value === 'Remote' && mentionsRestriction(description)
  return {
    workplace: value as NormalizedJob['workplace'],
    worldwide: worldwide && value === 'Remote',
    location: restricted ? 'Worldwide · Check location limits in description' : location,
    ...(restricted && { reviewLocation: true }),
  }
}

const skills = [
  'JavaScript',
  'TypeScript',
  'React',
  'React Native',
  'Node.js',
  'Next.js',
  'Vue',
  'Angular',
  'Svelte',
  'HTML',
  'CSS',
  'Tailwind',
  'Python',
  'Django',
  'FastAPI',
  'Java',
  'Spring',
  'C++',
  'C#',
  '.NET',
  'Ruby',
  'Rails',
  'PHP',
  'Laravel',
  'Rust',
  'Kotlin',
  'Swift',
  'Flutter',
  'Android',
  'iOS',
  'Scala',
  'GraphQL',
  'API',
  'REST API',
  'Linux',
  'Docker',
  'Kubernetes',
  'AWS',
  'Azure',
  'GCP',
  'CI/CD',
  'Terraform',
  'DevOps',
  'SRE',
  'Git',
  'GitHub',
  'Kafka',
  'Redis',
  'PostgreSQL',
  'SQL',
  'MySQL',
  'MongoDB',
  'Snowflake',
  'Spark',
  'dbt',
  'BigQuery',
  'Pandas',
  'PyTorch',
  'TensorFlow',
  'Machine Learning',
  'AI',
  'LLM',
  'NLP',
  'Data Science',
  'Tableau',
  'Power BI',
  'Excel',
  'Data Analysis',
  'Figma',
  'Illustrator',
  'Photoshop',
  'UX',
  'UI',
  'Webflow',
  'WordPress',
  'Product Design',
  'User Research',
  'Design Systems',
  'Project Management',
  'Product Management',
  'Agile',
  'Scrum',
  'Jira',
  'Asana',
  'Notion',
  'SEO',
  'Google Ads',
  'Google Analytics',
  'Social Media',
  'Email Marketing',
  'Copywriting',
  'Content Marketing',
  'HubSpot',
  'Salesforce',
  'CRM',
  'B2B',
  'B2C',
  'SaaS',
  'Zendesk',
  'Customer Success',
  'Customer Support',
  'Account Management',
  'Recruiting',
  'Accounting',
  'QuickBooks',
]
const canonical = new Map(skills.map((skill) => [skill.toLowerCase(), skill]))
for (const [alias, name] of Object.entries({
  nodejs: 'Node.js',
  reactjs: 'React',
  'react.js': 'React',
  nextjs: 'Next.js',
  'vue.js': 'Vue',
  golang: 'Go',
  postgres: 'PostgreSQL',
  k8s: 'Kubernetes',
  llms: 'LLM',
  'artificial intelligence': 'AI',
}))
  canonical.set(alias, name)
const skillPattern = new RegExp(
  '(?<!\\w)(?:' +
    [...canonical.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escapeRE)
      .join('|') +
    ')(?!\\w)',
  'gi',
)

function extractTags(title: string, description: string, tags: string[]) {
  const result = new Map<string, string>()
  function add(tag: string) {
    const name = canonical.get(tag.toLowerCase()) ?? tag
    if (name.length >= 2 && name.length <= 48 && !result.has(name.toLowerCase()))
      result.set(name.toLowerCase(), name)
  }
  for (const tag of title.match(skillPattern) ?? []) add(tag)
  if (/\bGo\b/.test(title) && !/go.to.market/i.test(title)) add('Go')
  for (const tag of tags) add(plain(tag, 64))
  for (const tag of description.match(skillPattern) ?? []) add(tag)
  return [...result.values()].slice(0, 24)
}

// Buyer briefs usually describe a deliverable instead of an occupation.
// The source text takes precedence over machine translations.
const projectRules: Rules = [
  [
    'Translation',
    /\b(?:translat\w*|interpreter|subtitl\w*|locali[sz]ation|traduc\w*|traduç\w*)\b|ترجم|翻訳|字幕|ترجمه|перевод/iu,
  ],
  [
    'Video & Audio',
    /\b(?:videos?|v[ií]deos?|voice[- ]?over|voice actor|podcast\w*|music\w*|mixing|dubbing|reels?|animation|animator|audio|film\w*|youtube editor|sound design|motion graphics?)\b|فيديو|مونتاج|تعليق صوتي|موشن|صوتي|ویدیو|動画|映像|ナレーション|音声|ボイス|歌ってみた|видео/iu,
  ],
  [
    'Architecture & Construction',
    /\b(?:floor plans?|civil engineer\w*|building plans?|construction|interior design|architectural|architecture|architect|autocad|revit|residential|interiores|arquitetura)\b(?!.*\b(?:cloud|web|solution|it|software)\b)|معماري|تصميم داخلي|تصميم منزل|مخطط|建築/iu,
  ],
  ['Photography', /\b(?:photograph\w*|photo editing|retouch\w*|fotograf\w*)\b|تصوير|写真/iu],
  [
    'Design',
    /\b(?:logos?|packaging|graphics?|branding|illustrat\w*|drawing|portrait|artwork|mascot|flyers?|posters?|banner|brochure|cartoon\w*|photoshop|canva|figma|logotipo|3d|identidade visual)\b|تَ?صميم (?:شعار|هوية)|شعار|هوية بصرية|لوجو|جرافيك|طراحی لوگو|ロゴ|イラスト|デザイン|キャラクター|立ち絵|アイコン|漫画|似顔絵|логотип/iu,
  ],
  [
    'Marketing',
    /\b(?:google ads|instagram|facebook|tiktok|adwords|meta ads|social networks?|youtube channel|tráfego|redes sociais)\b|تسويق|اعلانات|إعلانا|مسوق|تواصل اجتماعي|سئو|集客|реклам/iu,
  ],
  [
    'Writing',
    /\b(?:writing|write|blog\w*|manuscript|editing|proofread\w*|articles?|copywriter|redação|redator|rédaction)\b|كتابة|كاتب|محتوى|تولید محتوا|執筆|記事|小説|ライティング/iu,
  ],
  [
    'Operations',
    /\b(?:data entry|virtual assistant|admin|transcri\w+|bookkeeping|excel|spreadsheet\w*|retyping)\b|ادخال بيانات|إدخال بيانات|مساعد افتراضي|データ入力/iu,
  ],
  [
    'Engineering',
    /\b(?:wordpress|html|shopify|wix|websites?|sites?|landing page|e-?commerce|app[s]?|automation|saas|bot|python|react|php|coding|programming|portal|android|ios|plugin|aplicativo|tienda|loja|n8n|api)\b|برمج|منصة|متجر|موقع|تطبيق|مبرمج|سایت|アプリ|システム開発|ホームページ|сайт/iu,
  ],
  [
    'Data & AI',
    /\b(?:gpt|chatgpt|chatbot|artificial intelligence|analytics|dashboards?)\b|ذكاء اصطناعي|تحليل بيانات|هوش مصنوعی|機械学習/iu,
  ],
  [
    'Consulting',
    /\b(?:consult\w*|adviso\w*|business plan|feasibility|impact assessment|evaluation|specialist|especialista)\b|دراسة جدوى|استشار|コンサル/iu,
  ],
  ['Design', /تصميم|مصمم|طراحی|طراح|дизайн/iu],
]

export function projectFields(
  row: NormalizedJob,
  english?: { title: string; description: string },
): NormalizedJob {
  if (!row.contact) return row
  const tags = english ? extractTags(english.title, english.description, row.tags) : row.tags
  const category =
    choose(projectRules, row.title, english?.title ?? '') ||
    (row.category !== 'Other' ? row.category : '') ||
    choose(categoryRules, english?.title ?? '', tags.join(' ')) ||
    choose(projectRules, tags.join(' '), (english?.description || row.description).slice(0, 200)) ||
    'Other'
  return { ...row, tags, category }
}

export function projectLanguage(title: string, description: string, hint?: string) {
  const text = (title + ' ' + description).slice(0, 2500).replace(/https?:\/\/\S+/g, ' ')
  const known = hint && /^[a-z]{2}$/.test(hint) ? hint : ''
  if (/[぀-ヿ]/u.test(text)) return 'ja'
  if (/[가-힣]/u.test(text)) return 'ko'
  if (/\p{Script=Han}{2}/u.test(text)) return 'zh'
  if (/\p{Script=Bengali}{3}/u.test(text)) return 'bn'
  if (/\p{Script=Devanagari}{3}/u.test(text)) return 'hi'
  if (/\p{Script=Arabic}{3}/u.test(text))
    return ['fa', 'ur', 'ar'].includes(known) ? known : /[گچپژ]/.test(text) ? 'fa' : 'ar'
  if (/\p{Script=Cyrillic}{3}/u.test(text))
    return /[їієґ]/i.test(text) ? 'uk' : ['bg', 'uk'].includes(known) ? known : 'ru'
  if (known && known !== 'en') return known
  // A short technical title alone is poor evidence of a language.
  if (text.trim().length < 55) return 'en'
  const top = detectAll(text)[0]
  return top &&
    top.accuracy > 0.72 &&
    /^(fr|es|de|it|tr|pt|id|nl|vi|pl|ro|sv|th|tl|ms|el|cs|sw)$/.test(top.lang)
    ? top.lang
    : 'en'
}
export function normalize(raw: RawJob): NormalizedJob | null {
  const url = externalURL(raw.url)
  const title = plain(raw.title, 300)
  const company = plain(raw.company, 180)
  const externalId = raw.externalId?.trim()
  if (!url || !title || !company || !externalId || externalId.length > 2048) return null

  const description = plain(raw.description, 60_000, true)
  const location = qualifiedLocation(plain(raw.location, 1600), title)
  const countries = findCountries(
    (raw.countries ?? []).map((name) => plain(name, 100)),
    location,
  )
  const employment =
    choose(employmentRules, plain(raw.employment, 100).replaceAll('_', ' '), title) || 'Unspecified'
  const levels = (raw.tags ?? []).filter((tag) =>
    /^(?:junior|senior|internship|lead|director|manager|mid[- ]level|entry[- ]level)$/i.test(tag),
  )
  const seniority =
    employment === 'Internship'
      ? 'Internship'
      : choose(levelRules, title, levels.join(' ')) || 'Unspecified'
  const category =
    (raw.contact && choose(categoryRules, plain(raw.category, 180))) ||
    choose(categoryRules, title.split(/,| - /)[0], title, plain(raw.category, 180)) ||
    'Other'
  const salary = plain(raw.salary, 320)
  return {
    ...(raw.contact && contacts.includes(raw.contact)
      ? {
          contact: raw.contact,
          language: projectLanguage(title, description, raw.language),
          market: aliases.get(plain(raw.market, 100).toLowerCase()) ?? plain(raw.market, 100),
        }
      : {}),
    externalId,
    url,
    title,
    company,
    countries,
    description,
    employment,
    seniority,
    category,
    ...workplace(plain(raw.workplace, 48), location, title, description, countries),
    tags: extractTags(title, description, raw.tags ?? []),
    salary: /\d/.test(salary) ? salary : '',
    postedAt: timestamp(raw.postedAt),
    expiresAt: timestamp(raw.expiresAt),
    logo: externalURL(raw.logo),
  }
}
