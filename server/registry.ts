import { creative } from './creative.ts'
import { dataFeeds } from './dataFeeds.ts'
import { specialProjects } from './specialProjects.ts'
import { regions } from './regions.ts'
import { asia } from './asia.ts'
import { europe } from './europe.ts'
import { worldwide } from './worldwide.ts'
import { forumSources } from './freelance-forums.ts'
import { socialSources } from './freelance-social.ts'
import { freelanceBoards } from './freelance-boards.ts'
import { boards } from './boards.ts'
import { community } from './community.ts'
import { partners } from './partners.ts'
import { specialists } from './specialists.ts'
import { employers } from './employers.ts'

const requested = process.env.SOURCES?.split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const registry = [
  ...boards,
  ...specialists,
  ...community,
  ...employers,
  ...dataFeeds,
  ...creative,
  ...partners,
  ...forumSources,
  ...socialSources,
  ...freelanceBoards,
  ...asia,
  ...europe,
  ...worldwide,
  ...regions,
  ...specialProjects,
]
if (new Set(registry.map((s) => s.id)).size !== registry.length) throw Error('Duplicate source ID')
if (requested?.some((id) => !registry.some((feed) => feed.id === id)))
  throw Error('Unknown SOURCES id. Check the registry before restarting.')
export const sources = requested?.length ? registry.filter((s) => requested.includes(s.id)) : registry
