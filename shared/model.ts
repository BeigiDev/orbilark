import type { Preview, Selections, Group } from './filters.ts'
import type { Vertical, Contact } from './verticals.ts'
import type { NormalizedJob } from '../server/types.ts'

export const stages = ['Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'] as const
export type Stage = (typeof stages)[number]
export const dimensions = [
  'workplace',
  'employment',
  'seniority',
  'category',
  'specialty',
  'source',
] as const
export type Dimension = (typeof dimensions)[number]
export type View = 'Discover' | 'Saved' | 'Applications' | 'Sources'
export type Search = Record<Dimension, string[]> & {
  include?: Selections
  exclude?: Selections
  vertical: Vertical
  contact: Contact | ''
  direct: boolean
  market: string
  language: string
  q: string
  country: string
  worldwide: boolean
  salary: boolean
  days: number
  sort: 'Newest' | 'Relevance' | 'Company' | 'Updated'
  scope: 'all' | 'saved' | 'applications'
  page: number
  stage: Stage | ''
}
export const emptySearch: Search = {
  vertical: 'jobs',
  include: {},
  exclude: {},
  specialty: [],
  contact: '',
  direct: false,
  market: '',
  language: '',
  q: '',
  country: '',
  worldwide: false,
  salary: false,
  days: 0,
  sort: 'Newest',
  scope: 'all',
  page: 1,
  stage: '',
  workplace: [],
  employment: [],
  seniority: [],
  category: [],
  source: [],
}
export const pageSize = 20
export interface Job extends NormalizedJob {
  specialty?: string
  original?: { title: string; description: string }
  vertical: Vertical
  id: number
  source: string
  sourceName: string
  active: boolean
  saved: boolean
  stage: Stage | ''
  notes: string
  firstSeen: string
  lastSeen: string
  updated: string
}
export interface Results {
  jobs: Job[]
  total: number
  contactCounts: Partial<Record<Contact, number>>
  preview?: Preview
  facets: Record<Group, Record<string, number>>
}
export interface Feed {
  id: string
  name: string
  homepage: string
  interval: number
  lastSuccess: string | null
  lastAttempt: string | null
  next: string | null
  error: string | null
  count: number
  listed: number
  remote: number
  worldwide: number
  running: number
}
export type Assistant = { provider: 'Responses API' | 'Ollama'; model: string }
export type Turn = { role: 'user' | 'assistant'; text: string }
export interface Status {
  coverage?: {
    markets: Record<string, number>
    languages: Record<string, number>
    translated: number
    pending: number
    direct: number
  }
  vertical: Vertical
  sources: Feed[]
  saved: number
  applications: number
  stageCounts: Partial<Record<Stage, number>>
  total: number
  countries: string[]
  syncing: boolean
  ai: boolean
  assistant?: Assistant
  auto: boolean
}
export type Reply = {
  provider?: Assistant['provider'] | 'Local'
  model?: string
  text: string
  jobs?: Job[]
  total?: number
  search?: Search
}

// A pitch and an application use the same five durable tracker transitions.
const pitchStages: Record<Stage, string> = {
  Applied: 'Pitch sent',
  Interview: 'Discussing',
  Offer: 'Won',
  Rejected: 'Declined',
  Withdrawn: 'Withdrawn',
}
export function stageLabel(vertical: Vertical, stage: Stage) {
  return vertical === 'freelance' ? pitchStages[stage] : stage
}
