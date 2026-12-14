import type { Assistant } from '../shared/model.ts'

// Dashboard status should expose only the provider type and model name.
// Keep endpoint construction and credentials on the server.
export function responsesEndpoint(): URL | undefined {
  const url = URL.parse(process.env.CHAT_BASE_URL?.trim() || '')
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return
  url.pathname = url.pathname.replace(/\/+$/, '') + '/responses'
  return url
}

export function assistantConfig(): Assistant | undefined {
  // A partial remote configuration should never send requests to another provider.
  if (process.env.CHAT_BASE_URL || process.env.CHAT_API_KEY || process.env.CHAT_MODEL) {
    const model = process.env.CHAT_MODEL?.trim()
    if (!model || !process.env.CHAT_API_KEY?.trim() || !responsesEndpoint()) return
    return { provider: 'Responses API', model }
  }
  if (process.env.OLLAMA_URL)
    return { provider: 'Ollama', model: process.env.OLLAMA_MODEL || 'llama3.2' }
}
