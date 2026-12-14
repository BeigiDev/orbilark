import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { europe } from '../server/europe.ts'
import { normalize } from '../server/normalize.ts'

const posted = 'Mon, 14 Dec 2026 10:00:00 +0100'
function rss(link: string, fields: string, title = 'Brief', date = posted) {
  return (
    '<item><title>' +
    title +
    '</title><link>' +
    link +
    '</link><pubDate>' +
    date +
    '</pubDate>' +
    fields +
    '</item>'
  )
}
function fixture(t: TestContext, id: string, body: string) {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-14T12:00:00Z'))
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  return europe.find((s) => s.id === id)!.fetch()
}
function items(t: TestContext, id: string, ...entries: string[]) {
  return fixture(t, id, '<rss><channel>' + entries.join('') + '</channel></rss>')
}

test('Freelancehunt keeps attribution, stable project IDs and original currency', async (t) => {
  const item = rss(
    'https://freelancehunt.com/en/project/logo/47.html?utm_source=rss',
    '<description><![CDATA[Design a logo for our flyer.]]></description><category>Design</category>',
    'Logo - 450UAH',
  )
  const rows = await items(
    t,
    'freelancehunt',
    item,
    item,
    item.replace('freelancehunt.com', 'external.test'),
    item.replace('logo/47', 'logo/48').replace('Design a logo', 'Fake reviews'),
  )
  assert.equal(rows.length, 1)
  const job = normalize(rows[0])!
  assert.equal(job.externalId, '47')
  assert.equal(job.salary, '450UAH')
  assert.equal(job.title, 'Logo')
  assert.equal(job.contact, 'Platform')
  assert.equal(job.worldwide, false)
  assert.deepEqual(job.countries, [])
  assert.match(job.url, /utm_source=rss/)
})
test('Codeur reads budget and topics from the HTML header and omits the footer and addresses', async (t) => {
  const item = rss(
    'https://www.codeur.com/projects/559-appli',
    '<description type="html"><![CDATA[<p>Budget : 2 000 € - Catégories : Développement, API</p><p>Créer une interface moderne. Contact test@example.test</p><p><a>Voir ce projet sur Codeur</a></p>]]></description>',
    'Création d&amp;#39;une application',
  )
  const [row] = await items(t, 'codeur', item)
  assert.equal(row.language, 'fr')
  assert.equal(row.salary, '2 000 €')
  assert.equal(row.title, "Création d'une application")
  assert.equal(row.category, 'Engineering')
  assert.deepEqual(row.tags, ['Développement', 'API'])
  assert.match(row.description, /^Créer une interface/)
  assert.doesNotMatch(row.description, /Budget|Codeur|@/)
})
test('Graphiste reads Atom attributes and leaves author details on the site', async (t) => {
  const [row] = await fixture(
    t,
    'graphiste',
    '<feed><entry><link rel="alternate" href="https://graphiste.com/projects/424"/><published>2026-12-13T10:00:00+01:00</published><title>Maquette</title><content>Créer une brochure</content><category label="Brochure"/><author><name>hidden</name></author></entry></feed>',
  )
  assert.equal(row.externalId, '424')
  assert.deepEqual(row.tags, ['Brochure'])
  assert.equal(row.category, 'Design')
  assert.doesNotMatch(JSON.stringify(row), /hidden/)
})
test('Freelance.bg handles local time and removes stale posts and sellers', async (t) => {
  const item = rss(
    'https://freelance.bg/project-88.html',
    '<description>Търся дизайнер</description>',
    'Дизайн',
    'Sun, 13 Dec 2026 14:49:52 EET',
  )
  const rows = await items(
    t,
    'freelance-bg',
    item,
    item.replace('88', '89').replace('Дизайн', 'Предлагам услуги'),
    item.replace('88', '90').replace('2026', '2023'),
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].postedAt, '2026-12-13T12:49:52.000Z')
  assert.equal(rows[0].expiresAt, '2026-12-27T12:49:52.000Z')
})
test('Crebs accepts only explicit freelance contracts with an Italian calendar deadline', async (t) => {
  const item = rss(
    'https://crebs.it/lavori/studio/',
    '<description>Disegno</description><tipocontratto>Freelance</tipocontratto><expires_at>03 Gen 2027</expires_at><crebslocation>Roma</crebslocation>',
  )
  const rows = await items(
    t,
    'crebs',
    item,
    item.replace('studio', 'staff').replace('Freelance', 'Tempo indeterminato'),
    item.replace('studio', 'closed').replace('Gen 2027', 'Dic 2026'),
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].location, 'Roma')
  assert.equal(rows[0].expiresAt, '2027-01-03T22:59:59.000Z')
})
test('Workspace tenders use the explicit Moscow deadline, service and budget', async (t) => {
  const item = rss(
    'https://workspace.ru/tenders/seo-123/',
    '<description><![CDATA[<b>Требуемая услуга</b>: SEO<br/><b>Дата публикации</b>: 14.12.2026<br/><b>Крайний срок приема заявок</b>: 15.12.2026<br/><b>Бюджет</b>: до 400 000 руб<br/><b>Описание проекта</b>: Аудит сайта]]></description>',
  )
  const rows = await items(t, 'workspace-ru', item, item.replace('123', '124').replace('15.12', '13.12'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].description, 'Аудит сайта')
  assert.equal(rows[0].salary, 'до 400 000 руб')
  assert.deepEqual(rows[0].tags, ['Tender', 'SEO'])
  assert.equal(rows[0].expiresAt, '2026-12-15T20:59:59.000Z')
})
test('Crebs rejects a replaced feed despite accepting an empty freelance selection', async (t) => {
  await assert.rejects(fixture(t, 'crebs', '<html>Login</html>'), /Missing project feed/)
})
test('Project feeds reject XML entity declarations', async (t) => {
  await assert.rejects(fixture(t, 'codeur', '<!DOCTYPE x><rss/>'), /Unexpected XML/)
})
