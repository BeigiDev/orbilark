import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commissioned, creative, creativeFeed } from '../server/creative.ts'
import { normalize } from '../server/normalize.ts'

const now = Date.parse('2026-03-10')
const date = '2026-03-01'
function feed(title: string, url: string, posted = date) {
  return (
    '<rss><channel><item><title>' +
    title +
    '</title><link>' +
    url +
    '</link><pubDate>' +
    posted +
    '</pubDate><description>Brief Tags: [Art] [Contract]</description></item></channel></rss>'
  )
}
test('Design listings retain location, original URL and stable numeric identity', () => {
  const url = 'https://dribbble.com/jobs/12345-Artist?source=feed'
  const [job] = creativeFeed(
    'dribbble-jobs',
    feed('Studio is hiring for a position of Artist in Remote (UK)', url),
    now,
  )
  assert.equal(job.externalId, '12345')
  assert.equal(job.company, 'Studio')
  assert.equal(job.url, url)
  assert.equal(normalize(job)?.worldwide, false)
  assert.equal(normalize(job)?.workplace, 'Remote')
})
test('Indie game feeds preserve explicit worldwide roles and contract tags', () => {
  const [job] = creativeFeed(
    'indie-games',
    feed(
      'ABC is hiring an Animator to work from Anywhere',
      'https://www.workwithindies.com/careers/animator',
    ),
    now,
  )
  assert.equal(job.title, 'Animator')
  assert.equal(job.employment, 'Contract')
  assert.equal(normalize(job)?.worldwide, true)
})
test('Remote games do not imply international eligibility and a rolling window ages out', () => {
  const url = 'https://remotegamejobs.com/jobs/abc-animator'
  const title = 'ABC is hiring Animator (Remote Job)'
  const [job] = creativeFeed('remote-game-jobs', feed(title, url), now)
  assert.equal(normalize(job)?.worldwide, false)
  assert.equal(job.workplace, 'Remote')
  assert.equal(creativeFeed('remote-game-jobs', feed(title, url, '2025-11-01'), now).length, 0)
  for (const xml of ['<!DOCTYPE html>', feed(title, 'https://example.test/abc'), '<rss/>'])
    assert.throws(() => creativeFeed('remote-game-jobs', xml, now))
})
test('Client forms require an explicit independent opportunity and enforce the earlier deadline', () => {
  const job = {
    externalId: '1',
    title: 'Evaluator',
    company: 'Client',
    postedAt: date,
    url: 'https://example.test/job',
    description: 'Work as an independent contractor.',
    employment: 'Temporary/Contract',
  }
  assert.equal(commissioned(job, now)?.contact, 'Form')
  assert.equal(commissioned({ ...job, title: 'Talent pool' }, now), undefined)
  assert.equal(commissioned({ ...job, description: 'Full-time staff position' }, now), undefined)
  assert.equal(commissioned({ ...job, expiresAt: '2026-03-05' }, now), undefined)
  assert.equal(commissioned({ ...job, postedAt: '2025-06-01' }, now), undefined)
  assert.equal(
    commissioned({ ...job, expiresAt: '2026-03-15' }, now)?.expiresAt,
    '2026-03-15T00:00:00.000Z',
  )
  assert.equal(new Set(creative.map((s) => s.id)).size, creative.length)
})
