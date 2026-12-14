import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { open, chat, writer, save } from '../server/store.ts'
import { retrieve, overview } from '../server/retrieve.ts'
import { refresh } from '../server/sync.ts'
import { answer } from '../server/answer.ts'

test('Atlas upgrades v2 without replacing documents, chat history or embeddings', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-upgrade-'))
  const file = join(folder, 'legacy.db')
  let db = open(file)
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true })
  })
  const doc = writer(db)({ title: 'Original', text: 'Question from my handbook', source: 'Text' })
  const job = writer(db)({
    title: 'Programmer',
    text: 'Original brief',
    source: 'Sample',
    job: {
      origin: 'rove:3',
      url: 'https://example.test',
      remote: true,
      worldwide: true,
      category: 'Engineering',
      company: 'Sample',
      salary: '',
    },
  })
  const thread = save(db, { scope: doc, message: 'Original question' }, undefined, {
    text: 'Saved reply',
  })
  db.exec(`INSERT INTO vectors(piece,model,embedding) SELECT id,'example',X'00' FROM pieces;
  DROP INDEX listings_by_scope;
  ALTER TABLE documents DROP COLUMN vertical;
  ALTER TABLE documents DROP COLUMN contact;
  PRAGMA user_version=2;`)
  db.close()
  db = open(file)
  assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 3)
  assert.equal(db.prepare('SELECT count(*) n FROM vectors').get()?.n, 2)
  assert.equal(chat(db, thread.id)?.messages[1].text, 'Saved reply')
  assert.equal(overview(db, 'freelance').stats.items, 0)
  assert.equal((await retrieve(db, { scope: 'jobs', message: 'Original' }))[0].id, job)
  assert.equal(overview(db, 'all').stats.jobs, 1)
  assert.equal(overview(db, 'all').stats.documents, 1)
})

test('Freelance scopes isolate clients and filter routes, geography and budget before ranking', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'atlas-projects-'))
  const file = join(folder, 'sample.db')
  const upstream = new DatabaseSync(file)
  const db = open(':memory:')
  t.after(() => {
    db.close()
    upstream.close()
    rmSync(folder, { recursive: true })
  })
  upstream.exec(`CREATE TABLE jobs(id,preferred,notes);
 CREATE TABLE listings(id,source,payload,open,expires,vertical);
 CREATE TABLE sources(id,name,enabled);
 INSERT INTO sources VALUES('jobs','Sample',1)`)
  for (const [i, contact] of [
    undefined,
    'Email',
    'Message',
    'Form',
    'Reply',
    'unsafe@example.test',
  ].entries()) {
    const data = {
      title: 'Python developer',
      company: 'Test',
      employment: 'Freelance',
      category: 'Engineering',
      description:
        'Build Python dashboards. Contact sender@example.test or @poster or +1 (202) 555-0123.',
      salary: i === 1 ? 'USD 650' : '',
      workplace: 'Remote',
      worldwide: i === 1,
      countries: ['Canada'],
      url: 'https://example.test/post/' + i,
      tags: [],
      contact,
    }
    upstream.prepare("INSERT INTO jobs VALUES(?,?,'PRIVATE')").run(i, i)
    upstream
      .prepare("INSERT INTO listings VALUES(?,'jobs',?,1,'',?)")
      .run(i, JSON.stringify(data), i ? 'freelance' : 'jobs')
  }
  assert.equal(refresh(db, file), 5)
  assert.equal(overview(db, 'jobs').stats.items, 1)
  assert.equal(overview(db, 'freelance').stats.items, 4)
  assert.equal(overview(db, 'all').stats.jobs, 1)
  assert.equal(overview(db, 'all').stats.freelance, 4)
  const find = (message: string) => retrieve(db, { scope: 'freelance', message })
  const projects = await find('Find freelance projects')
  assert.equal(projects.length, 4)
  assert.ok(projects.every((s) => s.vertical === 'freelance' && s.contact))
  assert.equal((await find('Find freelance projects with email contact')).length, 1)
  assert.equal((await find('Show projects accepting direct messages'))[0]?.contact, 'Message')
  assert.equal((await find('Find projects with public replies'))[0]?.contact, 'Reply')
  assert.equal((await find('Show projects with client forms'))[0]?.contact, 'Form')
  assert.equal((await find('Compare projects with listed budgets')).length, 1)
  assert.equal((await find('Python in Germany')).length, 1)
  assert.equal((await retrieve(db, { scope: 'all', message: 'freelance Python' })).length, 4)
  assert.equal((await retrieve(db, { scope: 'jobs', message: 'freelance Python' })).length, 1)
  assert.equal((await find('Python in Canada')).length, 4)
  for (const [key, value] of Object.entries({
    CHAT_BASE_URL: 'https://example.test/v1',
    CHAT_MODEL: 'example-model',
    CHAT_API_KEY: 'test',
  })) {
    const old = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (old === undefined) delete process.env[key]
      else process.env[key] = old
    })
  }
  let sent = ''
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    sent = String(init.body)
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Use email [1]' }] }],
    })
  })
  const response = await answer(
    db,
    { scope: 'freelance', message: 'Python email' },
    [],
    new AbortController().signal,
  )
  assert.equal(response.provider, 'Responses API')
  assert.match(sent, /Email/)
  assert.doesNotMatch(sent, /PRIVATE|sender@|@poster|555-0123|example\.test/)
  upstream.exec('UPDATE listings SET open=0 WHERE id=1')
  assert.equal(refresh(db, file), 4)
  assert.deepEqual(await find('Python email'), [])
  upstream.exec(`ALTER TABLE listings ADD COLUMN english;
    ALTER TABLE listings ADD COLUMN language;
    ALTER TABLE listings ADD COLUMN market;
    UPDATE listings SET payload=json_set(payload,'$.contact','Platform','$.title','Interprète','$.description','Traduction médicale'),
    english='{"title":"Interpreter","description":"Medical translation"}',language='fr',market='France' WHERE id=2`)
  assert.equal(refresh(db, file), 4)
  const translated = await find('Interpreter platform proposal')
  assert.equal(translated.length, 1)
  assert.equal(translated[0].contact, 'Platform')
  assert.match(translated[0].title, /Interpreter/)
  const text = String(db.prepare("SELECT text FROM documents WHERE origin='rove:2'").get()?.text)
  assert.match(text, /Project market France/)
  assert.match(text, /Interprète/)
  assert.match(text, /Medical translation/)
  assert.ok((await find('direct contact')).every((row) => row.contact !== 'Platform'))
})
