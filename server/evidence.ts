import type { Job } from '../shared/model.ts'

// A question and the relevant passage often use different words, e.g. pay and salary.
const topics = [
  /\b(?:pay|salary|salaries|compensation|wages?|hourly|usd|gbp|eur|budget|fee|rate)\b|\p{Sc}/iu,
  /\b(?:deadlines?|deliverables?|milestones?|proposals?|bids?|submission)\b/i,
  /\b(?:visas?|sponsor\w*|immigration|work permits?|authori[sz]\w*|right to work)\b/i,
  /\b(?:eligible|eligibility|based in|located in|reside\w*|locations?|time[- ]?zones?|overlap|utc|gmt|work from|worldwide|where)\b/i,
  /\b(?:skills?|qualifications?|require\w*|experience|must have|proficien\w*|familiar\w*)\b/i,
]
const words = (value: string) => new Set(value.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#]+/gu))

function excerpt(text: string, question: string, limit: number) {
  if (text.length <= limit || limit < 80) return text.slice(0, limit).toWellFormed()
  const terms = words(question)
  for (const word of terms)
    if (/^(?:an|and|are|can|do|does|for|from|in|is|it|of|or|the|this|to|what|with|you)$/.test(word))
      terms.delete(word)
  const weights = topics.map((topic) => (topic.test(question) ? 8 : 1))
  const count = Math.ceil(limit / 480)
  const width = Math.floor(limit / count) - 4
  const margin = Math.floor(width / 5)
  const step = width - 2 * margin
  const passages = []
  // Rank the whole description. Keep context on both sides so a match near a
  // boundary still includes nearby qualifiers such as "we cannot sponsor".
  for (let i = 0; i < text.length; i += step) {
    const body = text.slice(i, i + step + 24)
    let score = i === 0 ? 1 : 0
    for (const word of words(body)) if (terms.has(word)) score += 3
    topics.forEach((topic, index) => {
      if (topic.test(body)) score += weights[index]
    })
    passages.push({ start: Math.max(0, i - margin), end: i + step + margin, score })
  }
  const selected = passages
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.start - b.start)
  let end = 0
  let result = ''
  for (const passage of selected) {
    if (passage.start > end) result += ' … '
    result += text.slice(Math.max(end, passage.start), passage.end)
    end = passage.end
  }
  return (result.trim() + (end < text.length ? '…' : '')).toWellFormed()
}

const field = (value: string, limit: number) =>
  value
    .replace(/(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/[^\s<>@]{1,254}@[^\s<>@]{1,254}/gu, '[see post]')
    .replace(/\+?\d(?:[ ().-]*\d){8,}/g, '[see post]')
    .slice(0, limit)
    .toWellFormed()

// This allowlist is the provider boundary. Never spread a Job into a prompt.
export function publicListing(job: Job, question: string, limit = 5000) {
  const countries = job.countries.slice(0, 32)
  if (job.countries.length > countries.length) {
    const query = question.toLowerCase()
    const named = job.countries.find((country) => query.includes(country.toLowerCase()))
    if (named && !countries.includes(named)) countries[countries.length - 1] = named
  }
  return {
    ...(job.vertical === 'freelance'
      ? {
          vertical: job.vertical,
          contact: job.contact,
          language: field(job.language ?? '', 3),
          market: field(job.market ?? '', 120),
          // The title and excerpt already reflect a stored translation. Never send
          // the nested original record or any additional translation metadata.
          translated: !!job.original,
        }
      : {}),
    title: field(job.title, 300),
    company: field(job.company, 180),
    location: field(job.location, 500),
    countries: countries.map((country) => field(country, 80)),
    countriesTruncated: countries.length < job.countries.length,
    category: field(job.category, 48),
    specialty: field(job.specialty ?? '', 64),
    workplace: field(job.workplace, 48),
    employment: field(job.employment, 48),
    seniority: field(job.seniority, 48),
    worldwide: job.worldwide,
    salary: field(job.salary, 320),
    tags: job.tags.slice(0, 24).map((tag) => field(tag, 48)),
    sourceName: field(job.sourceName, 100),
    active: job.active,
    postedAt: field(job.postedAt, 24),
    description: excerpt(field(job.description, 60_000), question, Math.max(0, Math.min(5000, limit))),
  }
}
