import { dimensions, type Job, type Reply, type Search, type Turn } from '../shared/model.ts'

export type JobRef = Pick<Job, 'id' | 'title' | 'company'>
export type ChatLine = Pick<Reply, 'text' | 'provider' | 'model' | 'search' | 'total'> & {
  role: 'user' | 'assistant' | 'error' | 'stopped'
  at: number
  // Older conversations predate source labels and listing status.
  jobs?: Array<
    JobRef &
      Pick<Job, 'location' | 'workplace' | 'worldwide'> &
      Partial<Pick<Job, 'sourceName' | 'active' | 'reviewLocation'>>
  >
}
export type Thread = {
  id: string
  name: string
  job?: JobRef
  updated: number
  messages: ChatLine[]
  draft: string
  pinned: boolean
}

export function asJobRef({ id, title, company }: JobRef): JobRef {
  return { id, title, company }
}

export function fresh(job?: JobRef): Thread {
  // randomUUID is unavailable on the HTTP origin used by some Tailscale clients.
  const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
  return {
    id,
    job: job && asJobRef(job),
    name: '',
    updated: Date.now(),
    pinned: false,
    messages: [],
    draft: '',
  }
}

export function titleOf(thread: Thread) {
  const title =
    thread.name ||
    (thread.job && thread.job.title + ' at ' + thread.job.company) ||
    thread.messages[0]?.text ||
    thread.draft ||
    'New chat'
  return title.trim().replace(/\s+/g, ' ').slice(0, 90)
}

export function replyLine(reply: Reply): ChatLine {
  // Drop tracker data, URLs and descriptions before storing any match cards.
  const { text, provider, model, search, total } = reply
  const jobs = reply.jobs?.map((j) => ({
    ...asJobRef(j),
    location: j.location,
    workplace: j.workplace,
    worldwide: j.worldwide,
    sourceName: j.sourceName,
    active: j.active,
    ...(j.reviewLocation && { reviewLocation: true }),
  }))
  return { role: 'assistant', at: Date.now(), text, provider, model, search, total, jobs }
}

export function contextFor(messages: ChatLine[]): Turn[] {
  return messages
    .slice(-6)
    .flatMap(({ role, text }): Turn[] =>
      role === 'user' || role === 'assistant' ? [{ role, text: text.slice(0, 1800) }] : [],
    )
}

export function question(thread: Thread, text: string, filters: Search, useResponses: boolean) {
  const lastSearch = thread.messages.findLast((line) => line.search)?.search
  // Preserve citation order. An empty search also replaces the preceding set of references.
  const previous = useResponses
    ? thread.messages.findLast((line) => line.role === 'assistant' && (line.jobs || line.search))
    : undefined
  return {
    message: text,
    current: lastSearch && (lastSearch.vertical ?? 'jobs') === filters.vertical ? lastSearch : filters,
    jobId: thread.job?.id,
    previousJobIds: previous?.jobs?.slice(0, 6).map((job) => job.id),
    history: useResponses ? contextFor(thread.messages) : undefined,
  }
}

export function sortThreads(threads: Thread[], query: string) {
  const term = query.trim().toLowerCase()
  return threads
    .filter(
      (thread) =>
        (thread.messages.length || thread.draft.trim() || thread.name || thread.pinned) &&
        (!term ||
          titleOf(thread).toLowerCase().includes(term) ||
          thread.messages.some((line) => line.text.toLowerCase().includes(term))),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated)
}

function validJob(j: JobRef) {
  return j && Number.isSafeInteger(j.id) && typeof j.title === 'string' && typeof j.company === 'string'
}
function validLine(line: ChatLine) {
  if (
    !['assistant', 'user', 'stopped', 'error'].includes(line.role) ||
    typeof line.text !== 'string' ||
    typeof line.at !== 'number' ||
    (line.total !== undefined && (!Number.isSafeInteger(line.total) || line.total < 0))
  )
    return false
  if (
    line.jobs !== undefined &&
    (!Array.isArray(line.jobs) ||
      line.jobs.some(
        (j) =>
          !validJob(j) ||
          typeof j.location !== 'string' ||
          (j.sourceName !== undefined && typeof j.sourceName !== 'string') ||
          (j.active !== undefined && typeof j.active !== 'boolean'),
      ))
  )
    return false
  const s = line.search
  return (
    s === undefined ||
    (!!s &&
      typeof s.q === 'string' &&
      typeof s.country === 'string' &&
      typeof s.sort === 'string' &&
      typeof s.scope === 'string' &&
      typeof s.stage === 'string' &&
      dimensions.every(
        (key) =>
          (key === 'specialty' && s[key] === undefined) ||
          (Array.isArray(s[key]) && s[key].every((x) => typeof x === 'string')),
      ))
  )
}

// A browser may contain replies from providers no longer supported. Keep the
// message and citations, but drop stale provider and model metadata.
export function normalizeProvider(line: { provider?: string; model?: string }) {
  if (line.provider && !['Local', 'Ollama', 'Responses API'].includes(line.provider)) {
    delete line.provider
    delete line.model
  }
}
const keyPrefix = 'rove-conversation-v1-'
export function restoreThreads(storage: Storage): Thread[] {
  const list: Thread[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(keyPrefix)) continue
    try {
      const t: Thread = JSON.parse(storage.getItem(key)!)
      if (
        !t ||
        key !== keyPrefix + t.id ||
        !Array.isArray(t.messages) ||
        typeof t.updated !== 'number' ||
        typeof t.draft !== 'string' ||
        typeof t.name !== 'string' ||
        typeof t.pinned !== 'boolean' ||
        typeof t.id !== 'string' ||
        (t.job !== undefined && !validJob(t.job)) ||
        !t.messages.every(validLine)
      )
        continue
      t.messages.forEach(normalizeProvider)
      // An interrupted turn from a reload should be retriable, never auto-sent.
      if (t.messages.at(-1)?.role === 'user')
        t.messages.push({ role: 'stopped', text: 'Response interrupted.', at: t.updated })
      list.push(t)
    } catch {
      /* An unreadable entry must not hide the rest of the history. */
    }
  }
  return list.sort((a, b) => b.updated - a.updated)
}

export function persist(storage: Storage, t: Thread, remove = false) {
  const key = keyPrefix + t.id
  if (remove || (!t.messages.length && !t.draft.trim() && !t.name && !t.pinned)) storage.removeItem(key)
  else storage.setItem(key, JSON.stringify(t))
}

export function messageText(line: ChatLine) {
  const matches = line.jobs
    ?.map(
      (j, i) =>
        `[${i + 1}] ${j.title} at ${j.company}` +
        (j.sourceName ? ' · ' + j.sourceName : '') +
        (j.active === false ? ' (closed)' : ''),
    )
    .join('\n')
  return line.text + (matches ? '\n\n' + matches : '')
}

export function transcript(t: Thread) {
  return [
    titleOf(t),
    t.job ? t.job.title + ' · ' + t.job.company : '',
    ...t.messages.map((line) => {
      const who = line.role === 'user' ? 'You' : 'Orbilark'
      return who + ' · ' + new Date(line.at).toLocaleString() + '\n' + messageText(line)
    }),
  ]
    .filter(Boolean)
    .join('\n\n')
}
