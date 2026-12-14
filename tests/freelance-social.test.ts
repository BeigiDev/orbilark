import test from 'node:test'
import assert from 'node:assert/strict'
import { socialSources } from '../server/freelance-social.ts'
import { normalize } from '../server/normalize.ts'

const source = socialSources.find((s) => s.id === 'v2ex-outsourcing')!
const url = 'https://www.v2ex.com/t/42'
const project = {
  id: url,
  url,
  title: '[项目外包] 寻找 GIS 开发团队',
  date_published: new Date(Date.now() - 86400_000).toISOString(),
  content_html: '<p>预算 4,000 元。联系：projects at example.test</p>',
}
const feed = (...items: unknown[]) => Response.json({ home_page_url: source.homepage, items })

test('V2EX keeps project facts, publication links and contact methods without copying addresses', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => feed(project))
  const result = await source.fetch()
  assert.equal(result.length, 1)
  const job = normalize(result[0])!
  assert.equal(job.contact, 'Email')
  assert.equal(job.url, url)
  assert.equal(job.employment, 'Freelance')
  assert.equal(job.worldwide, false)
  assert.equal(job.salary, '4,000 元')
  assert.doesNotMatch(JSON.stringify(job), /example\.test/)
  assert.equal(Date.parse(job.expiresAt) - Date.parse(job.postedAt), 30 * 86400_000)
})
test('V2EX respects explicit local requirements and distinguishes messages from replies', async (t) => {
  const second = 'https://www.v2ex.com/t/43'
  t.mock.method(globalThis, 'fetch', async () =>
    feed(
      {
        ...project,
        title: '[杭州] 兼职项目招聘设计师',
        content_html: '需要坐班，不支持远程。请私信我。',
      },
      {
        ...project,
        id: second,
        url: second,
        title: '招远程工程师 项目制',
        content_html: '按里程碑付款。请回复。',
      },
    ),
  )
  const jobs = (await source.fetch()).map(normalize)
  assert.deepEqual(
    jobs.map((j) => [j?.contact, j?.workplace, j?.worldwide]),
    [
      ['Message', 'On-site', false],
      ['Reply', 'Remote', false],
    ],
  )
  assert.deepEqual(jobs[0]?.countries, ['China'])
})
test('V2EX excludes offers, discussion, unpaid work, closed posts and malformed or stale records', async (t) => {
  const excluded = [
    { title: '[个人接单] 寻找项目外包合作' },
    { title: '讨论项目制开发' },
    { content_html: '请访问网站。' },
    { content_html: '已找到。请回复。' },
    { content_html: '无偿。请回复。' },
    { hidden: true },
    { deleted: true },
    { url: 'https://example.test/t/42' },
    { id: 'different' },
    { date_published: 'bad date' },
    { date_published: '2019-01-01T00:00:00Z' },
  ]
  t.mock.method(globalThis, 'fetch', async () =>
    feed(...excluded.map((row) => ({ ...project, ...row }))),
  )
  assert.deepEqual(await source.fetch(), [])
})
test('V2EX rejects unexpected or empty feeds', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => feed())
  await assert.rejects(source.fetch(), /Missing V2EX/)
})
