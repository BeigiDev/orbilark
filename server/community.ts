import { decode } from 'html-entities'
import { getJSON } from './http.ts'
import { isRow, str, type Row } from './boards.ts'
import type { Source, RawJob } from './types.ts'

const month = 31 * 86400000
function dateRange(item: Row) {
  const postedAt = str(item.created_at)
  const start = Date.parse(postedAt)
  if (!Number.isFinite(start) || start + month <= Date.now() || start > Date.now() + 86400000) return
  return { postedAt, expiresAt: new Date(start + month).toISOString() }
}
const vacancy =
  /\b(?:engineers?|engineering|devs?|developer|founder|designer|managers?|leads?|director|architect|scientist|specialist|recruiter|sales|product|researcher|marketing|interns?|analyst|operations|consultant|programmer|cto|cfo|sre|admin|roles?|positions?|openings?|hiring|writers?|support|full[- ]?stack|backend|frontend)\b/i
const hn = 'https://hn.algolia.com/api/v1/'
const homepage = 'https://news.ycombinator.com/'
function story(item: Row, thread: string): RawJob | undefined {
  const dates = dateRange(item)
  const id = str(item.id)
  if (
    !dates ||
    str(item.parent_id) !== thread ||
    !/^\d+$/.test(id) ||
    item.type !== 'comment' ||
    !item.author
  )
    return
  const body = decode(
    str(item.text)
      .replace(/<p>|<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  ).replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi, '[see original post]')
  const header = body.split('\n')[0].trim()
  const [company, ...parts] = header
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
  if (
    !company ||
    company.length > 85 ||
    company.includes('://') ||
    header.length > 500 ||
    /\b(?:no longer hiring|positions? filled|closed|seeking work)\b/i.test(body)
  )
    return
  const role = parts.find((part) => vacancy.test(part) && !part.includes('://'))
  if (!role || role.length > 150) return
  const location = parts
    .filter(
      (s) =>
        s !== role &&
        !/\b(?:full[- ]?time|contract|part[- ]?time|visa|salary|USD|equity)\b|\$|https?:/i.test(s),
    )
    .join(' · ')
  // Only trust an explicit workplace in the header. Mixed on-site/remote
  // advertisements need human review and don't qualify as worldwide.
  const onsite = /\b(?:on[- ]?site|in[- ]office|no remote)\b/i.test(header)
  const workplace = /hybrid/i.test(header)
    ? 'Hybrid'
    : onsite
      ? 'On-site'
      : /\bremote\b/i.test(header)
        ? 'Remote'
        : ''
  return {
    ...dates,
    externalId: id,
    url: homepage + 'item?id=' + id,
    title: role,
    company,
    workplace,
    location,
    employment: header,
    description: body.trim(),
    tags: ['Hiring thread'],
  }
}

export const community: Source[] = [
  {
    id: 'hn-hiring',
    name: 'Hacker News · Who is hiring?',
    homepage: homepage + 'submitted?id=whoishiring',
    intervalHours: 12,
    async fetch() {
      const index = await getJSON(hn + 'search_by_date?tags=story,author_whoishiring&hitsPerPage=10')
      if (!isRow(index) || !Array.isArray(index.hits)) throw Error('Missing thread index')
      const storyId = index.hits.find(
        (hit) =>
          isRow(hit) &&
          hit.author === 'whoishiring' &&
          /^Ask HN: Who is hiring\?/i.test(str(hit.title)) &&
          dateRange(hit),
      )?.objectID
      if (!/^\d+$/.test(str(storyId))) throw Error('Missing recent hiring thread')
      const thread = await getJSON(hn + 'items/' + storyId)
      if (!isRow(thread) || !Array.isArray(thread.children) || str(thread.id) !== storyId)
        throw Error('Invalid hiring thread')
      return thread.children.filter(isRow).flatMap((item) => story(item, storyId) ?? [])
    },
  },
]
