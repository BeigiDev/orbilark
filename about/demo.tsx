import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import {
  Bookmark,
  BriefcaseBusiness,
  Feather,
  Globe2,
  Search,
  X,
  ChevronDown,
  ChartNoAxesCombined,
  Orbit,
  PenTool,
  Camera,
  Braces,
  AudioLines,
  type LucideIcon,
} from 'lucide-react'
import { Appearance } from '../src/Appearance'

const samples: {
  title: string
  company: string
  type: 'Jobs' | 'Freelance'
  place: string
  pay: string
  icon: LucideIcon
  details: string
}[] = [
  {
    title: 'Senior Data Analyst',
    company: 'Northwind Studio',
    type: 'Jobs',
    place: 'Worldwide',
    pay: '$105k – $135k / year',
    icon: ChartNoAxesCombined,
    details:
      'Build SQL dashboards and Python models for a distributed retail team. Full-time, remote with four hours of overlap with UTC.',
  },
  {
    title: 'Product Designer',
    company: 'Fieldnote',
    type: 'Jobs',
    place: 'Europe',
    pay: '€80k – €95k / year',
    icon: Orbit,
    details:
      'Lead product research and shape a Figma design system for a mapping tool. Remote within Europe.',
  },
  {
    title: 'Frontend Engineer',
    company: 'Juniper Labs',
    type: 'Jobs',
    place: 'Canada',
    pay: 'CA$125k / year',
    icon: Braces,
    details:
      'Design accessible React components with TypeScript. This remote, full-time role requires Canadian work authorization.',
  },
  {
    title: 'Illustrate a travel journal',
    company: 'Harbor Editions',
    type: 'Freelance',
    place: 'Worldwide',
    pay: '$2,400 fixed',
    icon: PenTool,
    details:
      'Create six editorial illustrations of coastal cities for print and web. Send a portfolio and availability directly to the art director.',
  },
  {
    title: 'Edit a documentary short',
    company: 'Swell Films',
    type: 'Freelance',
    place: 'Japan',
    pay: '¥180,000 fixed',
    icon: Camera,
    details:
      'Turn an hour of footage into a four-minute video with English subtitles. Apply through the project platform.',
  },
  {
    title: 'Podcast sound design',
    company: 'Cedar & Vale',
    type: 'Freelance',
    place: 'Worldwide',
    pay: '$70 / hour',
    icon: AudioLines,
    details:
      'Design audio transitions and mix three science podcasts. Contact the producer directly with two audio samples.',
  },
]

function Catalog() {
  const [tab, choose] = useState('Jobs')
  const [query, search] = useState('')
  const [saved, save] = useState<string[]>([])
  const [expanded, expand] = useState('')
  const matches = samples.filter(
    ({ type, title, company, details, place }) =>
      (tab === 'Saved' ? saved.includes(title) : tab === type) &&
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) => [title, company, details, place].join(' ').toLowerCase().includes(word)),
  )
  return (
    <>
      <div className="controls">
        <div role="group" aria-label="Sample listings">
          {(['Jobs', 'Freelance', 'Saved'] as const).map((label, i) => {
            const Icon = [BriefcaseBusiness, Feather, Bookmark][i]
            return (
              <button
                key={label}
                aria-pressed={tab === label}
                onClick={() => {
                  choose(label)
                  search('')
                  expand('')
                }}
              >
                <Icon size={17} />
                {label}
                {i === 2 && saved.length > 0 ? ' (' + saved.length + ')' : ''}
              </button>
            )
          })}
        </div>
        <label className="lookup">
          <Search size={18} />
          <input
            aria-label="Search sample listings"
            type="search"
            placeholder="Role, skill or country"
            maxLength={100}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button aria-label="Clear search" onClick={() => search('')}>
              <X size={16} />
            </button>
          )}
        </label>
      </div>
      <div className="list">
        <span className="sr" role="status">
          {matches.length} matches
        </span>
        {matches.map(({ title, company, icon: Icon, details, place, pay }) => {
          const active = expanded === title
          const bookmarked = saved.includes(title)
          return (
            <article key={title}>
              <div className="row">
                <div className={'glyph tone' + samples.findIndex((x) => x.title === title)}>
                  <Icon size={24} />
                </div>
                <button
                  className="role"
                  aria-expanded={active}
                  onClick={() => expand(active ? '' : title)}
                >
                  <span>
                    {title}
                    <ChevronDown size={16} />
                  </span>
                  <small>{company}</small>
                </button>
                <span className="place">
                  <Globe2 size={16} />
                  {place}
                </span>
                <span className="pay">{pay}</span>
                <button
                  className="save"
                  aria-pressed={bookmarked}
                  aria-label={'Bookmark ' + title}
                  onClick={() => save(bookmarked ? saved.filter((x) => x !== title) : [...saved, title])}
                >
                  <Bookmark size={20} fill={bookmarked ? 'currentColor' : 'none'} />
                </button>
              </div>
              {active && <p>{details}</p>}
            </article>
          )
        })}
        {!matches.length && (
          <div className="empty">
            {tab === 'Saved' && !saved.length ? (
              <p>Bookmark a job or project to see it here.</p>
            ) : (
              <>
                <p>No sample listings match this search.</p>
                <button onClick={() => search('')}>Clear search</button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}

createRoot(document.getElementById('catalog')!).render(<Catalog />)
createRoot(document.getElementById('appearance')!).render(<Appearance />)

function revealAnswer() {
  if (location.hash === '#privacy') {
    const answer = document.getElementById('privacy') as HTMLDetailsElement
    answer.open = true
    answer.scrollIntoView()
  }
}
window.addEventListener('hashchange', revealAnswer)
document.querySelector('a[href="#privacy"]')?.addEventListener('click', revealAnswer)
revealAnswer()
