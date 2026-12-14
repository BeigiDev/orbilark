import test from 'node:test'
import assert from 'node:assert/strict'
import {
  freelas,
  guruProjects,
  peoplePerHour,
  worldBankNotices,
  worldwide,
} from '../server/worldwide.ts'
import { normalize } from '../server/normalize.ts'

const now = Date.parse('2026-03-16T12:15:00Z')
const opens = '2026-03-15T00:00:00Z'
const closes = '2026-03-21T00:00:00Z'
const notice = {
  id: 'OP000123',
  notice_type: 'Request for Expression of Interest',
  notice_status: 'Published',
  procurement_method_code: 'INDV',
  project_ctry_name: 'Micronesia, Federated States of',
  contact_email: 'buyer@example.org',
  contact_organization: 'Infrastructure Agency',
  submission_date: opens,
  submission_deadline_date: closes,
  notice_lang_name: 'French',
  bid_description: 'Étude de la résilience',
  notice_text:
    '<p>Coordonner la recherche. <a href="mailto:buyer@example.org">Contact</a> buyer@example.org</p>',
}

test('published World Bank individual consultancies require an active window and inquiry email', () => {
  const results = worldBankNotices(
    {
      procnotices: [
        notice,
        null,
        { ...notice, contact_email: 'unavailable' },
        { ...notice, notice_text: 'Use the procurement portal.' },
        { ...notice, notice_type: 'Award' },
        { ...notice, notice_status: 'Withdrawn' },
        { ...notice, procurement_method_code: 'FIRM' },
        { ...notice, submission_deadline_date: opens },
        { ...notice, submission_date: closes },
        { ...notice, id: '../other' },
        { ...notice, submission_deadline_date: 'unknown' },
      ],
    },
    now,
  )
  assert.equal(results.length, 1)
  const [job] = results
  assert.equal(job.contact, 'Email')
  assert.ok(job.tags?.includes('Email for enquiries'))
  assert.equal(job.market, 'Micronesia')
  assert.equal(job.language, 'fr')
  assert.equal(
    job.url,
    'https://projects.worldbank.org/en/projects-operations/procurement-detail/OP000123',
  )
  assert.doesNotMatch(JSON.stringify(job), /buyer@example.org|<p>/)
  assert.equal(job.expiresAt, '2026-03-21T00:00:00.000Z')
  assert.deepEqual(normalize(job)?.countries, [])
  assert.equal(normalize(job)?.worldwide, false)
  assert.equal(
    worldBankNotices({ procnotices: [{ ...notice, project_ctry_name: 'Caribbean' }] }, now)[0].market,
    undefined,
  )
  assert.deepEqual(worldBankNotices({ procnotices: [notice] }, Date.parse(closes)), [])
})

function people(changes: Record<string, unknown> = {}) {
  const attributes = {
    title: 'Edit our annual report',
    proj_desc: 'Edit the English copy. Email hidden@example.org',
    item_type: 'job',
    item_state: 'open',
    privacy: 'P',
    open: true,
    underModeration: false,
    posted_dt: '2026-03-15 01:23:00',
    expiry_dt: '2026-03-21 01:23:00',
    url: 'https://www.peopleperhour.com/freelance-jobs/editing/edit-50',
    currency: 'GBP',
    budget: '100',
    project_type: 'hourly',
    category: { cate_name: 'Writing' },
    sub_category: { subcate_name: 'Editing' },
    client: { country_code: 'GB', public_name: 'Private client name' },
    location_type: 'remote_country',
    where_can_bid: 'ZA',
    ...changes,
  }
  const payload = { entities: { projects: { '50': { id: '50', type: 'projects', attributes } } } }
  return peoplePerHour(
    'window.PPHReact.initialState=' + JSON.stringify(payload) + ';\n window.PPHReact.data={};',
    now,
  )
}
test('PeoplePerHour separates client market, permitted bidder countries and workplace', () => {
  const [job] = people()
  assert.equal(job.contact, 'Platform')
  assert.equal(job.market, 'United Kingdom')
  assert.equal(job.workplace, 'Remote')
  assert.equal(job.salary, 'GBP 100 per hour')
  assert.deepEqual(normalize(job)?.countries, ['South Africa'])
  assert.doesNotMatch(JSON.stringify(job), /Private client name|hidden@example/)
  const globalBids = normalize(people({ where_can_bid: 'ALL', location_type: 'remote' })[0])
  assert.deepEqual(globalBids?.countries, [])
  assert.equal(globalBids?.worldwide, false)
  for (const change of [
    { open: false },
    { item_state: 'closed' },
    { underModeration: true },
    { privacy: 'N' },
    { expiry_dt: 'invalid' },
    { url: 'https://example.net/freelance-jobs/offer-50' },
    { proj_desc: 'Unpaid project' },
  ]) {
    assert.deepEqual(people(change), [])
  }
})

test('99Freelas handles encoded Portuguese, removes tracking and validates both timestamps', () => {
  const html = `<li class="result-item" data-id="101" data-nome="Produ&ccedil;&atilde;o">
 <a href="/project/producao-101?fs=t">Produção</a>
 <p class="item-text information">Vídeo | Publicado:
 <b class="datetime" cp-datetime="${Date.parse(opens)}"></b>
 <b class="datetime-restante" cp-datetime="${Date.parse(closes)}"></b></p>
 <div class="item-text description formatted-text" data-content="Produzir v&iacute;deo."></div></li>`
  const [job] = freelas(html, now)
  assert.equal(job.language, 'pt')
  assert.equal(job.market, 'Brazil')
  assert.equal(job.title, 'Produção')
  assert.equal(job.description, 'Produzir vídeo.')
  assert.equal(job.url, 'https://www.99freelas.com.br/project/producao-101')
  assert.equal(job.contact, 'Platform')
  assert.equal(normalize(job)?.worldwide, false)
  assert.deepEqual(freelas(html.replace('producao-101', 'producao-999'), now), [])
  assert.deepEqual(freelas(html.replace('datetime-restante', 'other'), now), [])
  assert.deepEqual(freelas(html, Date.parse(closes)), [])
})

test('Guru uses active quote actions, removes search parameters and bounds relative dates', () => {
  const html = `<div class="jobRecord__meta">Posted <strong>2 hrs ago</strong></div>
 <h2 class="jobRecord__title"><a v-pre href="/jobs/interpreter/120&SearchUrl=search.aspx?">Interpreter</a></h2>
 <div class="jobRecord__budget"><strong>Under $250</strong></div>
 Send before <strong>Mar 21, 2026</strong>
 <a title="Send a Quote">Submit</a><p class="jobRecord__desc" v-pre>Interpret a business call.</p>`
  const [job] = guruProjects(html, now)
  assert.equal(job.url, 'https://www.guru.com/jobs/interpreter/120')
  assert.equal(job.contact, 'Platform')
  assert.equal(job.salary, 'Under $250')
  assert.equal(job.postedAt, '2026-03-16T10:00:00.000Z')
  assert.equal(
    guruProjects(html.replace('2 hrs ago', 'on Mar 14, 2026'), now)[0].postedAt,
    '2026-03-14T00:00:00.000Z',
  )
  assert.deepEqual(guruProjects(html.replace('Send a Quote', 'Closed'), now), [])
  assert.deepEqual(guruProjects(html.replace('2 hrs ago', 'unknown'), now), [])
  assert.deepEqual(guruProjects(html, Date.parse(closes)), [])
})

test('worldwide sources are rolling and reject unexpected envelopes', () => {
  for (const parse of [peoplePerHour, guruProjects, freelas, worldBankNotices])
    assert.throws(() => parse('<html></html>', now))
  assert.throws(() => worldBankNotices({ procnotices: [] }, now))
  for (const s of worldwide) {
    assert.equal(s.vertical, 'freelance')
    assert.ok(!s.complete)
  }
})
