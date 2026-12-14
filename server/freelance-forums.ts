import { setTimeout as pause } from 'node:timers/promises'
import { compile } from 'html-to-text'
import { decode } from 'html-entities'
import { isRow, str, type Row } from './boards.ts'
import { getJSON } from './http.ts'
import type { RawJob, Source } from './types.ts'

interface Forum {
  id: string
  host: string
  name: string
  category: number
  skill: string
  paidOnly?: boolean
}
const forums: Forum[] = [
  {
    id: 'blender-artists',
    host: 'blenderartists.org',
    name: 'Blender Artists · Paid Work',
    category: 53,
    skill: 'Blender',
    paidOnly: true,
  },
  {
    id: 'mcneel',
    host: 'discourse.mcneel.com',
    name: 'McNeel · Jobs & Portfolios',
    category: 35,
    skill: 'Rhino',
  },
  {
    id: 'threejs',
    host: 'discourse.threejs.org',
    name: 'three.js · Jobs',
    category: 9,
    skill: 'three.js',
  },
  {
    id: 'arduino',
    host: 'forum.arduino.cc',
    name: 'Arduino · Jobs & Paid Consultancy',
    category: 42,
    skill: 'Arduino',
  },
]
const month = 30 * 86400000
const text = compile({
  wordwrap: false,
  limits: { maxDepth: 30, maxChildNodes: 1500 },
  selectors: [
    { selector: 'img', format: 'skip' },
    { selector: 'a', options: { ignoreHref: true } },
    { selector: 'aside', format: 'skip' },
    { selector: 'blockquote', format: 'skip' },
  ],
})
const selling =
  /\b(?:for[- ]hire|available(?=:)|available for|open to (?:work|projects|opportunities|freelance)|looking for (?:work|jobs?|clients?|opportunities)|seeking (?:work|projects|clients)|my services|hire me|lfw|i offer|we offer (?:professional|our)|my portfolio)\b/i
const unsuitable =
  /\b(?:unpaid|no (?:pay|compensation|budget)|rev(?:enue)?[- ]?share|referral bonus|not paid|work for free|non[- ]paid|volunteer project|royalt(?:y|ies)[- ](?:based|only)|equity[- ](?:only|based)|volunteers? (?:wanted|needed)|hobby project|deferred pay|permanent position|full[- ]time employee|internship)\b/i
const closedTitle =
  /\b(?:filled|closed|solved|cancelled|canceled|position taken|found someone|no longer (?:hiring|needed|looking))\b/i
const paid =
  /\b(?:paid|paying|will pay|budget|commission(?:ing)?|project[- ]based|contract(?:or)?|freelanc(?:e|er)|hourly rate|fixed[- ]price|send (?:me )?(?:a |your )?(?:rate|quote|price))\b/i
const hiring =
  /\b(?:hir(?:e|ing)|looking (?:for|to)|searching for|seeking|needed|wanted|i need|we need|help (?:me|us|with)|request|commissioning|we require)\b/i
const amountsInBrief =
  /(?:[$£€]\s?\d[\d,.]*|\b(?:USD|EUR|GBP)\s?\d[\d,.]*|\b\d[\d,.]*\s?(?:USD|EUR|GBP)\b)(?:\s?(?:-|–|to)\s?[$£€]?\d[\d,.]*)?(?:\s?(?:\/|per )\s?(?:h(?:ours?|rs?)?|day|week|month|project|(?:completed )?(?:video|concept(?:\/video)?))\b)?/gi
const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi
function redact(value: string) {
  return value
    .replace(email, '[see original post]')
    .replace(/https?:\/\/\S+|@[\w.-]+|\+\d[\d ().-]{8,}\d/gi, '[see original post]')
}

function closedTopic(row: Row) {
  return (
    row.closed === true ||
    row.archived === true ||
    row.visible === false ||
    row.has_accepted_answer === true ||
    closedTitle.test(str(row.title)) ||
    (Array.isArray(row.tags) && row.tags.some((t) => closedTitle.test(str(isRow(t) ? t.slug : t))))
  )
}

// Discourse category lists can mix volunteer, employer and promotional posts.
// Inspect the original brief only, never email addresses or offers in replies.
function brief(forum: Forum, row: Row, first: Row, closed?: Set<string>): RawJob | undefined {
  const id = str(row.id)
  const title = str(row.title)
  const created = Date.parse(str(row.created_at))
  if (!title || !Number.isFinite(created) || created > Date.now() || created + month <= Date.now())
    return
  if (closedTopic(row) || first.hidden || first.deleted_at) {
    closed?.add(id)
    return
  }
  const markup = str(first.cooked).slice(0, 60000)
  const body = decode(text(markup))
  const message = title + '\n' + body
  if (
    /\b(?:position (?:has been |is )?filled|job (?:is )?closed|no longer (?:accepting|looking|hiring)|found someone)\b/i.test(
      body,
    )
  ) {
    closed?.add(id)
    return
  }
  if (body.length < 30 || selling.test(message) || unsuitable.test(message)) return
  // Keep the unit with a disclosed rate. Multiple amounts may fund distinct deliverables.
  const amounts = [...message.matchAll(amountsInBrief)]
  const budget = amounts.length === 1 ? amounts[0][0].replace(/[,.]+$/, '') : undefined
  if (!forum.paidOnly && (!hiring.test(message) || !(paid.test(message) || amounts.length))) return
  if (/\bfull[- ]time\b/i.test(message) && !/\b(?:contract|freelance|project[- ]based)\b/i.test(message))
    return

  const noEmail = /\b(?:no|don['’]t|do not) (?:send )?e-?mails?\b/i.test(body)
  const noMessage =
    /\b(?:no|don['’]t|do not) (?:send )?(?:dms?|pms?|private messages?|direct messages?)\b/i.test(body)
  const contact =
    !noEmail && (body.match(email) || /href="mailto:/i.test(markup))
      ? 'Email'
      : !noMessage && /\b(?:dm|pm|private message|direct message)\b/i.test(body)
        ? 'Message'
        : /\b(?:do not reply|no replies|don['’]t reply|apply (?:only |here|at|via)|application form|discord only)\b/i.test(
              body,
            )
          ? undefined
          : 'Reply'
  if (!contact) return
  const restriction = message.match(
    /\b(?:US|USA|United States|UK|United Kingdom|EU|Europe|Canada|Australia|India|North America)(?:[- ]based)?(?: (?:applicants?|residents?|candidates?))? only\b/i,
  )
  const location =
    restriction?.[0] ??
    (/\b(?:remote worldwide|worldwide remote|open worldwide|work from anywhere)\b/i.test(message)
      ? 'Worldwide'
      : '')
  const remote =
    /\bremote(?:ly)?\b/i.test(message) &&
    !/\b(?:no|not) remote\b|\bremote (?:control|sensor|device)\b/i.test(message)
  return {
    externalId: id,
    title: redact(title),
    company: forum.name.split(' · ')[0] + ' member',
    description: redact(body).slice(0, 3000),
    url: 'https://' + forum.host + '/t/' + id,
    postedAt: new Date(created).toISOString(),
    expiresAt: new Date(created + month).toISOString(),
    employment: 'Freelance',
    contact,
    category: /\b(?:software|engineer|python|developer|code|programming)\b/i.test(title)
      ? 'Engineering'
      : /blender|rhino|3d/i.test(forum.skill)
        ? 'Design'
        : '',
    tags: [forum.skill],
    location,
    workplace: remote ? 'Remote' : '',
    salary: budget,
  }
}

export const forumSources: Source[] = forums.map((forum) => ({
  id: 'forum-' + forum.id,
  name: forum.name,
  homepage: 'https://' + forum.host + '/c/' + forum.category,
  intervalHours: 12,
  vertical: 'freelance',
  allowEmpty: true,
  async fetch(closed) {
    const origin = 'https://' + forum.host
    const data = await getJSON(origin + '/c/' + forum.category + '.json')
    if (!isRow(data) || !isRow(data.topic_list) || !Array.isArray(data.topic_list.topics))
      throw Error('Missing topics')
    const topics = data.topic_list.topics
      .filter(isRow)
      .filter(
        (t) =>
          t.category_id === forum.category &&
          Number.isSafeInteger(t.id) &&
          Number(t.id) > 0 &&
          typeof t.title === 'string' &&
          Number.isFinite(Date.parse(str(t.created_at))),
      )
    if (!topics.length) throw Error('No valid topics')
    const rows: RawJob[] = []
    // Only the first category page, plus at most ten short, paced topic requests.
    let checked = 0
    for (const topic of topics) {
      const id = str(topic.id)
      if (closedTopic(topic)) {
        closed?.add(id)
        continue
      }
      const created = Date.parse(str(topic.created_at))
      if (
        topic.pinned ||
        topic.visible !== true ||
        created + month <= Date.now() ||
        created > Date.now() ||
        selling.test(str(topic.title)) ||
        unsuitable.test(str(topic.title)) ||
        checked >= 10
      )
        continue
      checked++
      await pause(500)
      let detail: unknown
      try {
        detail = await getJSON(origin + '/t/' + id + '.json')
      } catch (e) {
        if (e instanceof Error && e.message === 'HTTP 404') continue
        throw e
      }
      if (
        !isRow(detail) ||
        detail.id !== topic.id ||
        detail.category_id !== forum.category ||
        !isRow(detail.post_stream) ||
        !Array.isArray(detail.post_stream.posts)
      )
        throw Error('Missing topic details')
      const first = detail.post_stream.posts[0]
      if (
        !isRow(first) ||
        first.post_number !== 1 ||
        first.topic_id !== topic.id ||
        detail.visible !== true
      )
        continue
      const row = brief(forum, detail, first, closed)
      if (row) rows.push(row)
    }
    return rows
  },
}))
