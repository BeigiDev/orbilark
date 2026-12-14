import { test } from 'node:test'
import assert from 'node:assert/strict'
import { editorialCalls, wordpressBrief, wordpressProjects } from '../server/freelance-boards.ts'
import { normalize } from '../server/normalize.ts'

const now = Date.parse('2026-04-04T00:00:00Z')
const project = `<a href="https://jobs.wordpress.net/job/design-task/" class="job-card" data-category="design">
<h2 class="job-card__title">Design &amp; build</h2>
<span>&#127758; Remote</span><span>&#128196; Project</span></a>`
const fields = Object.entries({
  Company: 'Example',
  'Job Type': 'Project',
  Budget: '$1,000',
  Location: 'Canada',
})
  .map(
    ([k, v]) =>
      `<span class="job-sidebar__detail-label">${k}</span><span class="job-sidebar__detail-value">${v}</span>`,
  )
  .join('')
const detail = `<time class="entry-date published" datetime="2026-04-01T10:00:00-04:00"></time>
<div class="job-detail__body">Paid brief. Contact us at team&#64;example.org.</div>
<aside class="job-sidebar">
<div class="job-sidebar__apply"><a href="mailto:apply@example.org">Apply via Email</a></div>
${fields}</aside>`

test('WordPress Jobs isolates buyer project cards, excludes unrelated profiles and restricts fetch paths', () => {
  const cards = wordpressProjects(
    project +
      project.replace('Project', 'Full Time') +
      project.replace('job-card', 'candidate-card') +
      project.replace('design-task', '..') +
      project.replace('wordpress.net', 'wordpress.net.invalid'),
  )
  assert.deepEqual(cards, [{ slug: 'design-task', title: 'Design & build', remote: true }])
  assert.throws(() => wordpressProjects('<p>blocked</p>'))
  const brief = wordpressBrief(cards[0], detail, now)!
  assert.ok(brief)
  assert.doesNotMatch(JSON.stringify(brief), /example.org/)
  const job = normalize(brief)!
  assert.equal(job.contact, 'Email')
  assert.equal(job.workplace, 'Remote')
  assert.equal(job.worldwide, false)
  assert.deepEqual(job.countries, ['Canada'])
  assert.equal(job.salary, '$1,000')
  assert.equal(job.expiresAt, '2026-04-22T14:00:00.000Z')
})

test('WordPress rejects pro bono, expired or uncontactable work and malformed details', () => {
  const card = wordpressProjects(project)[0]
  for (const html of [
    detail.replace('Paid brief', 'Pro bono work'),
    detail.replace('$1,000', '$0'),
    detail.replace('mailto:', 'https://'),
    detail.replace('Project', 'Full Time'),
    detail.replace('2026-04', '2025-03'),
  ]) {
    assert.equal(wordpressBrief(card, html, now), undefined)
  }
  assert.throws(() => wordpressBrief(card, '<h1>malformed</h1>', now))
})

const editor =
  'Send your pitches to <a href="mailto:commissioning@example.org">commissioning@example.org</a>'
const card = (title: string, body: string) => `<div class="post-card"><h3>${title}</h3>
<div class="post-content">${body}</div><div class="post-author">${editor}</div></div>`
const feed = (
  body: string,
) => `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item>
<title>Calls for Pitches</title><link>https://www.freedomwithwriting.com/freedom/issue/</link>
<pubDate>Wed, 01 Apr 2026 10:00:00 +0000</pubDate>
<content:encoded><![CDATA[${body}]]></content:encoded></item></channel></rss>`

test('Pitch roundups keep paid calls separate, remove repeat calls and direct readers to the correct editor', () => {
  const xml = feed(
    card(
      'Print is seeking essays',
      editor + ' $150 to $400 per published piece. Deadline April 6, 2026.',
    ) +
      card('Studio seeks writers', editor + ' Rates begin at 12 cents per word.') +
      card('Studio seeks writers', editor + ' $99 per word'),
  )
  const [a, b, ...rest] = editorialCalls(xml, now)
  assert.equal(rest.length, 0)
  assert.equal(a.contact, 'Email')
  assert.equal(a.salary, '$150 to $400 per published piece')
  assert.equal(a.company, 'Print')
  assert.equal(a.expiresAt, '2026-04-06T23:59:59.000Z')
  assert.equal(b.salary, '12 cents per word')
  assert.equal(b.expiresAt, '2026-04-15T10:00:00.000Z')
  assert.notEqual(a.url, b.url)
  assert.match(a.url, /#:~:text=Print/)
  assert.doesNotMatch(JSON.stringify([a, b]), /example.org/)
  assert.equal(editorialCalls(xml, now + 15 * 86400000).length, 0)
})

test('Pitch routes require explicit public instructions, payment and a recent deadline', () => {
  const url = 'https://www.afar.com/about/pitch-guidelines'
  const calls = editorialCalls(
    feed(
      card('Travel is seeking stories', `They pay $200 per article. <a href="${url}">Pitch guide</a>`) +
        card('Missing client', `They pay $200. <a href="${url}/other">Unknown link</a>`) +
        card('Unpaid', editor + ' No pay. $500 in exposure.') +
        card('Expired', editor + ' $100. Deadline April 2, 2026.') +
        card('Unverified', editor) +
        card('Author biography', 'They pay $50.'),
    ),
    now,
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0].contact, 'Form')
  assert.equal(calls[0].url, url)
  assert.throws(() => editorialCalls('<!DOCTYPE rss>'))
  assert.throws(() => editorialCalls('<rss></rss>'))
  assert.throws(() => editorialCalls(feed('new format'), now))
})
