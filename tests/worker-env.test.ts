import test from 'node:test'
import assert from 'node:assert/strict'
import { workerEnv } from '../server/worker-env.ts'
test('Background workers receive only the settings their task needs', () => {
  const base = { Path: 'bin', SystemRoot: 'windows', DATA_DIR: 'data' }
  const incoming = {
    ...base,
    SOURCES: 'one,two',
    https_proxy: 'http://proxy.test',
    TRANSLATION_MODELS: 'models',
    CHAT_BASE_URL: 'https://chat.test',
    CHAT_MODEL: 'example',
    CHAT_API_KEY: 'secret',
    OLLAMA_URL: 'http://localhost:11434',
    OTHER_SECRET: 'secret',
  }
  assert.deepEqual(workerEnv('import', incoming), {
    ...base,
    SOURCES: 'one,two',
    https_proxy: 'http://proxy.test',
  })
  assert.deepEqual(workerEnv('translation', incoming), { ...base, TRANSLATION_MODELS: 'models' })
})
