export const contactLabels = {
  Email: 'Email',
  Message: 'Direct message',
  Reply: 'Public reply',
  Form: 'Client form',
  Platform: 'Platform proposal',
} as const
export type Contact = keyof typeof contactLabels
export type ListingScope = 'jobs' | 'freelance'
export type Scope = 'all' | ListingScope | 'documents' | number // one document id
export interface Status {
  jobs: number
  freelance: number
  documents: number
  chunks: number
  vectors: number
  vectorTarget: number
  semantic: 'ready' | 'indexing' | 'offline'
  encoder: string
  provider: 'Responses API' | 'Ollama' | 'Local'
  model: string
  syncEnabled: boolean
  syncing: boolean
  syncedAt: string | null
  syncError: string | null
}
export interface DocumentInfo {
  id: number
  title: string
  kind: 'job' | 'document'
  vertical?: ListingScope
  contact?: Contact
  updated: string
  chunks: number
  source: string
  url?: string
}
export interface Citation {
  id: number // document ID
  title: string
  kind: 'job' | 'document'
  vertical?: ListingScope
  contact?: Contact
  source: string
  url?: string
  passage: string
  section: number // 1-based passage
  method: 'keyword' | 'semantic' | 'hybrid' | 'reference'
}
export interface Message {
  id: number
  role: 'user' | 'assistant'
  text: string
  at: string
  sources?: Citation[] // [1] points to sources[0]
  provider?: string
  elapsedMs?: number
  scope: Scope
  localOnly: boolean
}
export interface ChatSummary {
  id: number
  title: string
  updated: string
  pinned: boolean
}
export interface Chat extends ChatSummary {
  messages: Message[]
}
export interface Ask {
  message: string
  chatId?: number
  scope: Scope
  localOnly?: boolean
  regenerate?: boolean
  limit?: number
}

// A selected document stays isolated. This shortcut is only for finding work.
export function requestsProjects(value: string) {
  return (
    /\b(?:freelanc(?:e|ers?|ing)|gigs?|direct[- ]client projects?)\b/i.test(value) &&
    !/\b(?:exclude|excluding|without|no|not) (?:any )?(?:freelanc\w*|gigs?)\b/i.test(value)
  )
}
export function isListingScope(value: Scope): value is ListingScope {
  return value === 'jobs' || value === 'freelance'
}
