import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { embed, shutdown } from '../server/embeddings.ts'

test('An absent interpreter fails predictably, without exposing input or blocking the queue', async (t) => {
  const interpreter = process.env.ATLAS_PYTHON
  t.after(() => {
    shutdown()
    if (interpreter === undefined) delete process.env.ATLAS_PYTHON
    else process.env.ATLAS_PYTHON = interpreter
  })
  process.env.ATLAS_PYTHON = fileURLToPath(new URL('./no-such-interpreter', import.meta.url))
  assert.deepEqual(await embed([]), [])
  for (let i = 0; i < 2; i++) {
    await assert.rejects(embed(['PRIVATE_INPUT']), {
      message: 'Local encoder unavailable. Check Python and encoder/setup.py.',
    })
  }
})

test('Closing the encoder cancels queued batches', async () => {
  const request = embed(['queued'])
  shutdown()
  await assert.rejects(request, /Encoder stopped/)
})

test(
  'Local MiniLM ranks paraphrases and preserves order across concurrent batches',
  {
    skip: process.env.ATLAS_TEST_ENCODER !== 'true',
  },
  async (t) => {
    t.after(shutdown)
    const [results, [query]] = await Promise.all([
      embed([
        ...Array(8).fill('Practice concert piano and sheet music.'),
        'Remote employment from anywhere.',
      ]),
      embed(['Where can I work from home?']),
    ])
    const similarity = (a: Float32Array, b: Float32Array) =>
      a.reduce((score, x, i) => score + x * b[i], 0)
    assert.equal(results.length, 9)
    for (const vector of [query, ...results]) {
      assert.equal(vector.length, 384)
      assert.ok(Math.abs(similarity(vector, vector) - 1) < 1e-5)
    }
    assert.ok(similarity(query, results[8]) > similarity(query, results[0]) + 0.2)
  },
)
