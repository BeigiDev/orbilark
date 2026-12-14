import type { Vertical, Contact } from '../shared/verticals.ts'
export interface Source {
  vertical?: Vertical
  market?: string
  /** Only for validated rolling feeds that can legitimately yield no matches. */
  allowEmpty?: boolean
  id: string
  name: string
  homepage: string
  intervalHours: number
  /** True only when the feed provides the entire list of open positions. */
  complete?: boolean
  fetch: (closed?: Set<string>) => Promise<RawJob[]>
}

export interface RawJob {
  language?: string
  market?: string
  contact?: Contact
  externalId: string
  url: string
  company: string
  title: string
  description: string
  location?: string
  countries?: string[]
  workplace?: string
  employment?: string
  category?: string
  tags?: string[]
  salary?: string
  postedAt?: string
  expiresAt?: string
  logo?: string
}

export interface NormalizedJob extends Required<Omit<RawJob, 'contact' | 'language' | 'market'>> {
  language?: string
  market?: string
  contact?: Contact
  workplace: 'Remote' | 'Hybrid' | 'On-site' | 'Unspecified'
  worldwide: boolean
  reviewLocation?: boolean
  seniority: string
}
