import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { citationButtons } from '../src/citations.ts'
import { emptySearch, type Job } from '../shared/model.ts'
import {
  contextFor,
  fresh,
  persist,
  question,
  replyLine,
  restoreThreads,
  sortThreads,
  titleOf,
  transcript,
  type ChatLine,
} from '../src/conversations.ts'

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  }
}

const ref = { id: 41, title: 'Visual Designer', company: 'Studio' }
const card = { ...ref, location: 'Canada', workplace: 'Remote' as const, worldwide: false }
const listing: Job = {
  vertical: 'jobs',
  ...card,
  active: true,
  saved: true,
  stage: 'Interview',
  notes: 'PRIVATE_NOTE',
  source: 'test',
  sourceName: 'Test Provider',
  externalId: 'external-41',
  url: 'https://example.test/41',
  logo: '',
  description: 'LONG_DESCRIPTION',
  countries: ['Canada'],
  category: 'Design',
  seniority: 'Junior',
  salary: '',
  employment: 'Full-time',
  tags: ['Figma'],
  firstSeen: '',
  lastSeen: '',
  updated: '',
  postedAt: '',
  expiresAt: '',
}
const user = (text: string): ChatLine => ({ role: 'user', text, at: 1 })

test('A job thread and its search matches keep only display fields in browser storage', () => {
  const storage = memoryStorage()
  const chat = fresh(listing)
  chat.messages.push(
    user('Find similar roles'),
    replyLine({ text: 'One match', jobs: [listing], total: 1 }),
  )
  persist(storage, chat)
  const [restored] = restoreThreads(storage)
  assert.deepEqual(restored.job, ref)
  assert.deepEqual(restored.messages[1].jobs, [{ ...card, active: true, sourceName: 'Test Provider' }])
  assert.equal(restored.messages[1].total, 1)
  assert.equal(titleOf(restored), 'Visual Designer at Studio')
  const persisted = storage.getItem(storage.key(0)!)!
  assert.doesNotMatch(
    persisted,
    /PRIVATE_NOTE|LONG_DESCRIPTION|external-41|example\.test|"saved"|Interview/,
  )
})

test('Follow-up questions use this thread’s latest search, job and history. New chats inherit none of them', () => {
  const chat = fresh(listing)
  const old = { ...emptySearch, q: 'first' }
  const latest = { ...emptySearch, q: 'second' }
  const dashboard = { ...emptySearch, country: 'Canada' }
  chat.messages.push(
    replyLine({ text: 'Old matches', search: old }),
    user('Try another'),
    replyLine({ text: 'Current matches [1]', search: latest, jobs: [listing] }),
    replyLine({ text: 'What next?' }),
  )
  assert.deepEqual(question(chat, 'Add salary', dashboard, true), {
    message: 'Add salary',
    current: latest,
    jobId: 41,
    previousJobIds: [41],
    history: [
      { role: 'assistant', text: 'Old matches' },
      { role: 'user', text: 'Try another' },
      { role: 'assistant', text: 'Current matches [1]' },
      { role: 'assistant', text: 'What next?' },
    ],
  })
  assert.equal(question(chat, 'Add salary', dashboard, false).history, undefined)
  assert.equal(question(chat, 'Add salary', dashboard, false).previousJobIds, undefined)
  const next = fresh()
  assert.notEqual(next.id, chat.id)
  assert.deepEqual(question(next, 'Start again', dashboard, true), {
    message: 'Start again',
    current: dashboard,
    jobId: undefined,
    previousJobIds: undefined,
    history: [],
  })
})

test('Only recent conversation text reaches the assistant, excluding metadata, errors and stopped turns', () => {
  const history = contextFor([
    user('Old message'),
    user('a'.repeat(1800) + 'overflow'),
    replyLine({ text: 'Jobs', jobs: [listing] }),
    replyLine({ text: 'Search', search: emptySearch }),
    { role: 'error', text: 'Failure', at: 3 },
    { role: 'stopped', text: 'Cancelled', at: 4 },
    replyLine({ text: 'Try a portfolio', provider: 'Responses API', model: 'fixture' }),
  ])
  assert.deepEqual(history, [
    { role: 'user', text: 'a'.repeat(1800) },
    { role: 'assistant', text: 'Jobs' },
    { role: 'assistant', text: 'Search' },
    { role: 'assistant', text: 'Try a portfolio' },
  ])
})

test('Follow-ups preserve card order across reloads, respect the limit and clear stale references', () => {
  const storage = memoryStorage()
  const chat = fresh()
  const jobs = [51, 15, 23, 19, 41, 12, 72].map((id) => ({ ...listing, id }))
  chat.messages.push(replyLine({ text: 'Design roles [2]', jobs, total: 32 }))
  persist(storage, chat)
  const [restored] = restoreThreads(storage)
  const followup = question(restored, 'Compare the first two', emptySearch, true)
  assert.deepEqual(followup.previousJobIds, [51, 15, 23, 19, 41, 12])
  assert.doesNotMatch(JSON.stringify(followup), /PRIVATE_NOTE|LONG_DESCRIPTION|Test Provider|Interview/)
  restored.messages.push(replyLine({ text: 'No matches', jobs: [], total: 0, search: emptySearch }))
  assert.deepEqual(question(restored, 'What about Spain?', emptySearch, true).previousJobIds, [])
})

test('Previously stored cards without source and status remain usable', () => {
  const storage = memoryStorage()
  const chat = fresh()
  chat.messages.push({ role: 'assistant', text: 'One match', at: 1, jobs: [card] })
  persist(storage, chat)
  const [restored] = restoreThreads(storage)
  assert.deepEqual(question(restored, 'What is the salary?', emptySearch, true).previousJobIds, [41])
})

test('Only references to supplied jobs turn into buttons, including inside Markdown tables', () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      skipHtml: true,
      remarkPlugins: [remarkGfm],
      rehypePlugins: [citationButtons(2)],
      children: [
        '**See [1]** [3] `[1]` [link [2]](https://example.test)',
        '',
        '|Role|Pay|Location|',
        '|---|---|---|',
        '|[2]|Unknown|Japan|',
      ].join('\n'),
    }),
  )
  assert.equal(html.match(/<button/g)?.length, 2)
  assert.match(html, /<strong>See <button value="1"/)
  assert.match(html, /<td data-label="Role"><button value="2"/)
  assert.match(html, /<td data-label="Location">Japan/)
  assert.match(html, /\[3\] <code>\[1\]<\/code>/)
})

test('Reload resumes drafts and marks an interrupted reply exactly once', () => {
  const storage = memoryStorage()
  const pending = { ...fresh(), messages: [user('Help me practise')], updated: 2 }
  const draft = { ...fresh(), draft: 'Follow up next week', updated: 1 }
  persist(storage, draft)
  persist(storage, pending)
  const [resumed, unsent] = restoreThreads(storage)
  assert.equal(resumed.id, pending.id)
  assert.deepEqual(
    resumed.messages.map((m) => m.role),
    ['user', 'stopped'],
  )
  assert.equal(unsent.id, draft.id)
  assert.equal(unsent.draft, draft.draft)
  assert.deepEqual(unsent.messages, [])
  persist(storage, resumed)
  assert.deepEqual(restoreThreads(storage), [resumed, unsent])
})

test('Pinned chats sort first, history searches titles and messages, and deletion is isolated', () => {
  const storage = memoryStorage()
  const pinned = { ...fresh(), name: 'Application plan', updated: 1, pinned: true }
  const latest = { ...fresh(), draft: 'A new idea', updated: 3 }
  const oldest = {
    ...fresh(),
    name: 'Resume',
    messages: [user('ab'), replyLine({ text: 'Highlight Figma work' })],
    updated: 2,
  }
  const chats = [fresh(), oldest, latest, pinned]
  for (const chat of chats) persist(storage, chat)
  assert.equal(storage.length, 3)
  assert.deepEqual(sortThreads(chats, ''), [pinned, latest, oldest])
  assert.deepEqual(sortThreads(chats, '  APPlication '), [pinned])
  assert.deepEqual(sortThreads(chats, 'figma'), [oldest])
  persist(storage, pinned, true)
  persist(storage, { ...latest, draft: '   ' })
  assert.deepEqual(
    restoreThreads(storage).map((t) => t.id),
    [oldest.id],
  )
})

test('Malformed and mismatched records leave the rest of the history readable', () => {
  const storage = memoryStorage()
  const keep = { ...fresh(), name: 'Keep' }
  storage.setItem('rove-grid', 'true')
  for (const bad of [
    '{',
    'null',
    { messages: 'broken' },
    { messages: [{ text: 42, at: 1 }] },
    { id: 'different' },
  ]) {
    const thread = { ...fresh(), name: 'Corrupted' }
    persist(storage, thread)
    const key = storage.key(storage.length - 1)!
    storage.setItem(key, typeof bad === 'string' ? bad : JSON.stringify({ ...thread, ...bad }))
  }
  persist(storage, keep)
  assert.deepEqual(
    restoreThreads(storage).map((t) => t.id),
    [keep.id],
  )
})

test('Plain-text export includes role context and matches while excluding drafts and private fields', () => {
  const chat = fresh(listing)
  chat.name = 'Design search'
  chat.draft = 'Unsent question'
  chat.messages.push(user('Focus on Canada'), replyLine({ text: 'One match', jobs: [listing] }))
  const text = transcript(chat)
  assert.match(
    text,
    /Design search.*Visual Designer.*Studio.*You.*Focus on Canada.*Orbilark.*One match.*Visual Designer at Studio/s,
  )
  assert.match(text, /\[1\] Visual Designer at Studio · Test Provider/)
  assert.doesNotMatch(text, /Unsent question|PRIVATE_NOTE|LONG_DESCRIPTION|Interview|example\.test/)
})
