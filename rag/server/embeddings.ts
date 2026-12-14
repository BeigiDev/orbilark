import { spawn } from 'node:child_process'
import { interpreter } from './python.ts'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const modelId = 'all-MiniLM-L6-v2-q8-751bff37-256'
const script = fileURLToPath(new URL('../encoder/worker.py', import.meta.url))

// Keep a single CPU worker warm across requests. All input travels over
// stdin. No texts, API credentials or diagnostics are forwarded to logs.
function start() {
  const python = interpreter()
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    ATLAS_ENCODER_DIR: process.env.ATLAS_ENCODER_DIR,
    PYTHONUTF8: '1',
  }
  const child = spawn(python, ['-B', script], {
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  })
  const lines = createInterface({ input: child.stdout })
  let pending: ((line?: string) => void) | undefined
  function stop() {
    if (worker?.stop === stop) worker = undefined
    pending?.()
    lines.close()
    child.kill()
  }
  child.once('error', stop)
  child.once('exit', stop)
  child.stdin.once('error', stop)
  child.stdout.once('error', stop)
  lines.on('line', (line) => pending?.(line))
  function encode(texts: string[]) {
    return new Promise<Float32Array[]>((resolve, reject) => {
      const timeout = setTimeout(stop, 45_000)
      pending = (line) => {
        pending = undefined
        clearTimeout(timeout)
        const buffer = line && Buffer.from(line, 'base64')
        if (!buffer || buffer.length !== texts.length * 384 * Float32Array.BYTES_PER_ELEMENT) {
          reject(new Error('Local encoder unavailable. Check Python and encoder/setup.py.'))
          return
        }
        const vectors = texts.map((_, i) => {
          const vector = new Float32Array(384)
          for (let j = 0; j < vector.length; j++)
            vector[j] = buffer.readFloatLE((i * vector.length + j) * 4)
          return vector
        })
        resolve(vectors)
      }
      child.stdin.write(JSON.stringify(texts) + '\n')
    })
  }
  return { encode, stop }
}

let worker: ReturnType<typeof start> | undefined
let previous = Promise.resolve()
let generation = 0

export function shutdown() {
  generation++
  worker?.stop()
}

// Queue one batch at a time so an interactive query can run between batches
// of a background document import. Preserve caller order across batches.
export async function embed(texts: string[]): Promise<Float32Array[]> {
  const id = generation
  const result: Float32Array[] = []
  for (let i = 0; i < texts.length; i += 8) {
    const batch = texts.slice(i, i + 8).map((text) => text.slice(0, 8192).toWellFormed())
    const request = previous.then(() => {
      if (id !== generation) throw Error('Encoder stopped')
      worker ??= start()
      return worker.encode(batch)
    })
    previous = request.then(
      () => {},
      () => {},
    )
    result.push(...(await request))
  }
  return result
}
