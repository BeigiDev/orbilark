import { setTimeout as pause } from 'node:timers/promises'

// The three sync workers share these queues. Space starts on large shared ATS
// hosts, and do not keep hitting a rate-limited publisher during the same run.
const intervals = new Map([
  ['apply.workable.com', 3000],
  ['api.ashbyhq.com', 1100],
  ['boards-api.greenhouse.io', 1100],
  ['api.lever.co', 1100],
])
const nextSlot = new Map<string, number>()
const cooldown = new Map<string, number>()

/** Feed URLs come only from the compiled-in registry. Bound timeout and decoded size. */
export async function getText(url: string, headers: Record<string, string> = {}) {
  const host = new URL(url).hostname
  const gap = intervals.get(host)
  if (gap) {
    const now = Date.now()
    const at = Math.max(now, nextSlot.get(host) ?? 0)
    nextSlot.set(host, at + gap)
    if (at > now) await pause(at - now)
  }
  if ((cooldown.get(host) ?? 0) > Date.now()) throw Error('HTTP 429')
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Orbilark/1.0 (personal job search)', ...headers },
    signal: AbortSignal.timeout(host === 'boards-api.greenhouse.io' ? 100000 : 25000),
  })
  if (!response.ok || !response.body) {
    if (response.status === 429) {
      const value = response.headers.get('retry-after') ?? ''
      const until = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value)
      cooldown.set(host, Math.max(Date.now() + 60_000, until || 0))
    }
    await response.body?.cancel()
    throw new Error('HTTP ' + response.status)
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 24 * 1024 * 1024) throw new Error('Feed exceeds 24 MiB')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function getJSON(url: string, headers?: Record<string, string>): Promise<unknown> {
  const body = await getText(url, headers)
  try {
    return JSON.parse(body)
  } catch {
    throw new Error('Unexpected non-JSON response')
  }
}
