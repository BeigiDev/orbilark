import { useState } from 'react'
import {
  ArrowUpRight,
  Sparkles,
  Search as Lens,
  RefreshCw,
  Trash2,
  Plus,
  ChevronRight,
  MapPin,
  Check,
  TriangleAlert,
  Globe2,
  BriefcaseBusiness,
  Laptop,
  CircleCheck,
  SearchCheck,
  Clock3,
  Mail,
  MessageCircle,
  MessagesSquare,
  ClipboardList,
  ShieldCheck,
  ArrowDown,
  FolderOpen,
  Languages,
} from 'lucide-react'
import { contactLabels, contactHints } from '../shared/verticals'
import { stageLabel, stages, type Job, type Search, type Status, type Stage } from '../shared/model'
import { age, Dialog, Mark, number, Save, SourceLink } from './common'
import { briefText, BriefLanguage, languageName, type Reading } from './BriefLanguage'
import { communities } from './directory'
import './panels.css'

const contactIcons = {
  Platform: BriefcaseBusiness,
  Email: Mail,
  Message: MessageCircle,
  Reply: MessagesSquare,
  Form: ClipboardList,
}

function ContactGuide({ job }: { job: Job }) {
  if (!job.contact || !job.active) return null
  const Icon = contactIcons[job.contact]
  const editorial = job.source === 'editorial-pitches'
  return (
    <section className="project-contact" aria-label="How to respond">
      <h3>
        <Icon size={19} />
        {contactLabels[job.contact]}
      </h3>
      <p>{contactHints[job.contact]}</p>
      <a href={job.url} rel="noreferrer" target="_blank">
        {editorial ? 'View submission instructions' : 'Open original post'} <ArrowUpRight size={16} />
      </a>
      <div>
        <ShieldCheck size={16} />
        <span>
          {editorial
            ? 'Payment depends on acceptance. Check the publication’s rates, rights and deadlines before pitching.'
            : 'Payment is not guaranteed. Verify the client and agree on scope, fees and milestones before starting.'}
        </span>
      </div>
    </section>
  )
}

export type Change = Partial<Pick<Job, 'saved' | 'stage' | 'notes'>>
export function Detail({
  job,
  reading,
  patch,
  ask,
  close,
}: {
  job: Job
  reading: Reading
  patch: (change: Change) => Promise<boolean>
  ask: () => void
  close: () => void
}) {
  const freelance = job.vertical === 'freelance'
  const text = briefText(job, reading.original)
  const [notes, edit] = useState(job.notes)
  const [error, setError] = useState(false)
  const [savedNotes, setSavedNotes] = useState(false)
  const bookmark = !job.saved && !job.stage && notes.trim()
  const change = async (fields: Change) => {
    const ok = await patch(fields)
    setError(!ok)
    if (fields.notes !== undefined) setSavedNotes(ok)
  }
  return (
    <Dialog title={freelance ? 'Project details' : 'Job details'} close={close}>
      <div className={freelance ? 'scroll detail project-detail' : 'scroll detail'}>
        <div className="role-byline">
          <Mark name={job.company} />
          <div>
            <strong>{job.company}</strong>
            <span>{job.postedAt ? 'Posted ' + age(job.postedAt) : 'Posting date unknown'}</span>
          </div>
          <Save job={job} onClick={() => change({ saved: !job.saved })} />
        </div>
        <h2 lang={text.language} dir="auto">
          {text.title}
        </h2>
        {freelance && <BriefLanguage job={job} reading={reading} />}
        <div className="role-location">
          <MapPin size={16} />
          {job.location || job.countries.join(', ') || 'Location not listed'}
        </div>
        {!job.active && (
          <p className="role-warning">
            <TriangleAlert size={17} />
            This listing is no longer active in the index.
          </p>
        )}
        {job.reviewLocation && (
          <p className="role-warning">
            <TriangleAlert size={17} />
            Advertised worldwide, but the listing mentions location restrictions. Check eligibility with
            the {freelance ? 'client' : 'employer'}.
          </p>
        )}
        {freelance && <ContactGuide job={job} />}
        <dl className="role-facts">
          {freelance && job.market && (
            <div>
              <dt>Project market</dt>
              <dd>{job.market}</dd>
            </div>
          )}
          {freelance && job.language && (
            <div>
              <dt>Original language</dt>
              <dd>{languageName(job.language)}</dd>
            </div>
          )}
          <div>
            <dt>Work mode</dt>
            <dd>
              {job.workplace}
              {job.worldwide ? ' · Worldwide' : ''}
            </dd>
          </div>
          {freelance ? (
            <div className={job.salary ? 'project-budget' : undefined}>
              <dt>Budget or rate</dt>
              <dd>{job.salary || 'Not listed'}</dd>
            </div>
          ) : (
            <div>
              <dt>Job type</dt>
              <dd>{job.employment}</dd>
            </div>
          )}
          <div>
            <dt>Category</dt>
            <dd>{job.category}</dd>
          </div>
          {freelance ? (
            <div>
              <dt>Source</dt>
              <dd>{job.sourceName}</dd>
            </div>
          ) : (
            <div>
              <dt>Experience</dt>
              <dd>{job.seniority}</dd>
            </div>
          )}
          {!freelance && job.salary && (
            <div className="role-salary">
              <dt>Compensation</dt>
              <dd>{job.salary}</dd>
            </div>
          )}
        </dl>
        <div className="role-track">
          <label>
            {freelance ? 'Pitch status' : 'Application status'}
            <select
              className="field"
              value={job.stage}
              onChange={(e) => change({ stage: e.target.value as Stage | '' })}
            >
              <option value="">{freelance ? 'Not pitched' : 'Not applied'}</option>
              {stages.map((x) => (
                <option key={x} value={x}>
                  {stageLabel(job.vertical, x)}
                </option>
              ))}
            </select>
          </label>
          {freelance && <p className="pitch-note">Updating your tracker never sends a message.</p>}
          <label>
            Private notes
            <textarea
              value={notes}
              onChange={(e) => {
                setSavedNotes(false)
                edit(e.target.value)
              }}
              className="field"
              rows={2}
              maxLength={10000}
              placeholder={
                freelance
                  ? 'Quoted rate, deliverables, follow-up date…'
                  : 'Contacts, next steps, interview dates…'
              }
            />
          </label>
          {notes !== job.notes ? (
            <button
              className="secondary"
              onClick={() => change({ notes, ...(bookmark ? { saved: true } : {}) })}
            >
              <Check size={16} />
              {bookmark ? (freelance ? 'Save project and notes' : 'Save job and notes') : 'Save notes'}
            </button>
          ) : (
            savedNotes && (
              <span role="status">
                <CircleCheck size={15} />
                Notes saved
              </span>
            )
          )}
        </div>
        <h3>{freelance ? 'Project brief' : 'Job description'}</h3>
        <div className="role-credit">
          {!freelance && <SourceLink job={job} />}
          <span title={new Date(job.lastSeen).toLocaleString()}>Last seen {age(job.lastSeen)}</span>
        </div>
        {job.tags.length > 0 && (
          <div className="tags">
            {job.tags.map((t) => (
              <span className="badge" key={t}>
                {t}
              </span>
            ))}
          </div>
        )}
        <div className="role-prose" dir="auto" lang={text.description ? text.language : 'en'}>
          {text.description || 'Read the full description on the original listing.'}
        </div>
        <p className="role-advice">
          {job.original && !reading.original && 'This brief was machine translated. '}
          {freelance
            ? 'Check the original brief for changes to availability, eligibility and response instructions.'
            : 'Confirm location, work authorization and time zone requirements with the employer.'}
        </p>
      </div>
      {error && (
        <p className="role-warning" role="alert">
          Change failed. Please retry.
        </p>
      )}
      <div className="footbar role-actions">
        <button onClick={ask} className="secondary">
          <Sparkles size={17} />
          Ask Orbilark
        </button>
        <a className="primary" target="_blank" rel="noreferrer" href={job.url}>
          {job.active
            ? freelance
              ? job.source === 'editorial-pitches'
                ? 'How to pitch'
                : 'View project'
              : 'View and apply'
            : 'View original'}
          <ArrowUpRight size={17} />
        </a>
      </div>
    </Dialog>
  )
}

export type Preset = { name: string; criteria: Search }
function describeSearch(search: Search) {
  const freelance = search.vertical === 'freelance'
  const details = [
    freelance ? 'Freelance' : 'Jobs',
    search.scope === 'saved'
      ? 'Saved'
      : search.scope === 'applications' && (freelance ? 'Pitches' : 'Applications'),
    search.stage && stageLabel(search.vertical, search.stage),
    search.contact && contactLabels[search.contact],
    search.direct && 'Direct only',
    search.language && languageName(search.language),
    search.market && search.market + ' market',
    search.q && '“' + search.q + '”',
    search.country,
    search.worldwide && 'Worldwide',
    ...search.workplace,
    ...search.category,
    ...(search.specialty ?? []),
    ...Object.entries(search.include ?? {}).map(([field, list]) => field + ' · ' + list.join(', ')),
    ...Object.entries(search.exclude ?? {})
      .filter(([, list]) => list.length)
      .map(([field, list]) => field + ' except ' + list.join(', ')),
    ...search.employment,
    ...search.seniority,
    ...search.source,
    search.salary && (freelance ? 'Budget listed' : 'Salary listed'),
    search.days === 1 ? 'Last 24 hours' : search.days > 1 && 'Last ' + search.days + ' days',
  ].filter(Boolean)
  return [details.join(' · ') || 'All jobs', search.sort].join(' · ')
}
export function Presets({
  items,
  change,
  apply,
  filters,
  close,
}: {
  items: Preset[]
  change: (x: Preset[]) => void
  apply: (x: Search) => void
  filters: Search
  close: () => void
}) {
  const [name, write] = useState('')
  return (
    <Dialog title="Saved searches" kind="popup" close={close}>
      <div className="scroll search-book">
        <h3>
          <SearchCheck size={19} />
          Current search
        </h3>
        <p>{describeSearch(filters)}</p>
        <form
          className="pair"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            change([{ name: name.trim(), criteria: { ...filters, page: 1 } }, ...items])
            write('')
          }}
        >
          <input
            aria-label="Search name"
            className="field"
            placeholder="Search name"
            maxLength={60}
            value={name}
            onChange={(e) => write(e.target.value)}
          />
          <button className="primary" disabled={!name.trim()}>
            <Plus size={16} />
            Save
          </button>
        </form>
        <p>Searches are saved in this browser.</p>
        {items.map((item, i) => (
          <div key={i} className="pair preset">
            <button aria-label={item.name} onClick={() => apply(item.criteria)}>
              <span>
                <strong>{item.name}</strong>
                <span>{describeSearch(item.criteria)}</span>
              </span>
              <ChevronRight size={17} />
            </button>
            <button
              className="icon"
              aria-label={'Remove ' + item.name}
              title="Remove search"
              onClick={() => change(items.filter((_, index) => index !== i))}
            >
              <Trash2 size={17} />
            </button>
          </div>
        ))}
      </div>
    </Dialog>
  )
}

const regions = [...new Set(communities.map((site) => site.region))].sort()
const simplify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
const directoryPageSize = 6

function CommunityDirectory() {
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('')
  const [limit, setLimit] = useState(directoryPageSize)
  const terms = simplify(query).split(/\s+/).filter(Boolean)
  const sites = communities.filter((site) => {
    if (region && site.region !== region) return false
    const text = simplify([site.region, site.market, site.name, site.hint].join(' '))
    return terms.every((term) => text.includes(term))
  })
  return (
    <section className="community-directory" id="communities" aria-labelledby="community-heading">
      <h2 id="community-heading" tabIndex={-1}>
        Manual directory
      </h2>
      <p>
        Explore boards and communities outside the live index. Their posts stay on the original sites and
        aren’t counted or translated here. Some sites require an account.
      </p>
      <div className="feed-filters directory-filters">
        <label>
          <Lens size={18} />
          <input
            type="search"
            value={query}
            aria-label="Search manual directory"
            placeholder="Country, site or skill"
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(directoryPageSize)
            }}
          />
        </label>
        <select
          aria-label="Directory region"
          value={region}
          onChange={(e) => {
            setRegion(e.target.value)
            setLimit(directoryPageSize)
          }}
        >
          <option value="">All regions</option>
          {regions.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      <div className="feed-caption">
        <div role="status">
          {sites.length
            ? 'Showing ' +
              Math.min(limit, sites.length) +
              ' of ' +
              sites.length +
              ' ' +
              (sites.length === 1 ? 'site' : 'sites')
            : 'No sites found'}
        </div>
        {(query || region) && (
          <button
            className="text"
            onClick={() => {
              setQuery('')
              setRegion('')
              setLimit(directoryPageSize)
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <ul>
        {sites.slice(0, limit).map(({ name, href, market, hint }) => (
          <li key={name}>
            <a href={href} target="_blank" rel="noreferrer">
              <strong>
                {name} <ArrowUpRight size={16} />
              </strong>
              <span className="directory-market">{market}</span>
              <span>{hint}</span>
            </a>
          </li>
        ))}
      </ul>
      {sites.length > limit && (
        <button className="secondary" onClick={() => setLimit(limit + directoryPageSize)}>
          Show {Math.min(directoryPageSize, sites.length - limit)} more{' '}
          {sites.length - limit === 1 ? 'site' : 'sites'} <ArrowDown size={16} />
        </button>
      )}
    </section>
  )
}

export function Sources({
  status,
  sync,
  browse,
}: {
  status: Status
  sync: () => void
  browse: (id: string, mode: string) => void
}) {
  const freelance = status.vertical === 'freelance'
  const item = freelance ? 'project' : 'job'
  const plural = item + 's'
  const count = (n: number) => number(n) + ' ' + (n === 1 ? item : plural)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('listed')
  const [order, setOrder] = useState('name')
  const field = mode === 'remote' || mode === 'worldwide' ? mode : 'listed'
  const feeds = status.sources.filter((s) => {
    if (mode === 'attention' && !s.error) return false
    if (field !== 'listed' && !s[field]) return false
    return (s.name + ' ' + s.id).toLowerCase().includes(query.trim().toLowerCase())
  })
  if (order === 'jobs') feeds.sort((a, b) => b[field] - a[field])
  else feeds.sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const jobs = feeds.reduce((n, s) => n + s[field], 0)
  const errors = status.sources.filter((s) => s.error).length
  const summaries = [
    {
      mode: 'listed',
      label: 'Unique ' + plural,
      icon: freelance ? FolderOpen : BriefcaseBusiness,
      value: status.total,
    },
    {
      mode: 'remote',
      label: 'Remote ' + plural,
      icon: Laptop,
      value: status.sources.reduce((n, s) => n + s.remote, 0),
    },
    {
      mode: 'worldwide',
      label: 'Worldwide ' + plural,
      icon: Globe2,
      value: status.sources.reduce((n, s) => n + s.worldwide, 0),
    },
    {
      mode: 'attention',
      label: 'Sync errors',
      icon: errors ? TriangleAlert : CircleCheck,
      value: errors,
    },
  ]
  return (
    <section className="sources">
      <div className="titlebar">
        <h1>{freelance ? 'Freelance sources' : 'Sources'}</h1>
        <button className="primary" onClick={sync} disabled={status.syncing}>
          <RefreshCw size={17} className={status.syncing ? 'spin' : ''} />
          {status.syncing ? 'Syncing' : 'Sync due sources'}
        </button>
      </div>
      <p className="feed-intro">
        Tracking {number(status.sources.length)} sources with automatic refresh{' '}
        {status.auto ? 'on' : 'off'}. Each {freelance ? 'project' : 'opening'} counts once across all
        sources.
        <button
          className="directory-jump"
          onClick={() => {
            const heading = document.getElementById('community-heading')
            heading?.focus({ preventScroll: true })
            heading?.scrollIntoView()
          }}
        >
          Manual directory ({communities.length} sites) <ArrowDown size={14} />
        </button>
      </p>
      {freelance && status.coverage && status.total > 0 && (
        <Coverage stats={status.coverage} total={status.total} />
      )}
      <div className="feed-summary" aria-label="Filter by coverage" role="group">
        {summaries.map(({ mode: key, label, icon: Icon, value }) => (
          <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
            <Icon size={20} />
            <strong>{number(value)}</strong>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="feed-filters">
        <label>
          <Lens size={18} />
          <input
            type="search"
            aria-label="Search sources"
            placeholder={freelance ? 'Search project sources' : 'Search employers and boards'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select aria-label="Source coverage" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="listed">All sources</option>
          <option value="remote">Remote {plural}</option>
          <option value="worldwide">Worldwide {plural}</option>
          <option value="attention">Sync errors</option>
        </select>
        <select aria-label="Sort sources" value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="name">Name A–Z</option>
          <option value="jobs">Most {plural}</option>
        </select>
      </div>
      <div className="feed-caption">
        <p className="feed-total" role="status">
          {feeds.length
            ? number(feeds.length) +
              ' ' +
              (feeds.length === 1 ? 'source' : 'sources') +
              ' · ' +
              count(jobs)
            : mode === 'attention' && !query
              ? 'No sync errors'
              : 'No sources match these filters.'}
        </p>
        {query || mode !== 'listed' ? (
          <button
            onClick={() => {
              setQuery('')
              setMode('listed')
            }}
            className="text"
          >
            Clear filters
          </button>
        ) : (
          <span>
            {freelance
              ? 'Choose a project count to browse briefs.'
              : 'Choose a job count to browse openings.'}
          </span>
        )}
      </div>
      {feeds.length > 0 && (
        <div className="feed-list">
          <div className="feed-heading" aria-hidden>
            <span>Publisher</span>
            <span>Last sync</span>
            <span>Refresh</span>
            <span>{freelance ? 'Projects' : 'Openings'}</span>
          </div>
          {feeds.map((s) => (
            <div key={s.id} className="feed">
              <a href={s.homepage} target="_blank" rel="noreferrer">
                <Mark name={s.name} />
                <span>
                  {s.name} <ArrowUpRight size={14} />
                </span>
              </a>
              <div
                className={
                  'feed-state' +
                  (s.running ? ' running' : s.error ? ' failed' : !s.lastSuccess ? ' pending' : '')
                }
                title={s.lastSuccess ? new Date(s.lastSuccess).toLocaleString() : ''}
              >
                {s.running
                  ? 'Syncing'
                  : s.error || (s.lastSuccess ? age(s.lastSuccess) : 'Waiting to sync')}
              </div>
              <div
                className="feed-interval"
                title={s.next ? 'Next sync ' + new Date(s.next).toLocaleString() : ''}
              >
                <Clock3 size={14} />
                Every {s.interval}h
              </div>
              <button
                disabled={!s[field]}
                aria-label={s.name + ' · ' + count(s[field])}
                onClick={() => browse(s.id, field)}
              >
                {count(s[field])}
                <ChevronRight size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      <CommunityDirectory />
    </section>
  )
}

function Coverage({ stats, total }: { stats: NonNullable<Status['coverage']>; total: number }) {
  const markets = Object.keys(stats.markets).length
  const languages = Object.keys(stats.languages).length
  const nonEnglish = stats.pending + stats.translated
  return (
    <section className="project-coverage" aria-label="Freelance coverage">
      <div>
        <h2>
          <Globe2 size={18} />
          {number(markets)} {markets === 1 ? 'market' : 'markets'} · {number(languages)}{' '}
          {languages === 1 ? 'language' : 'languages'}
        </h2>
        <p>
          {number(stats.direct)} with direct contact · {number(total - stats.direct)} through platforms
        </p>
      </div>
      <div>
        <h2>
          <Languages size={18} />
          English translations
        </h2>
        {nonEnglish ? (
          <>
            <progress
              aria-label="Briefs translated to English"
              value={stats.translated}
              max={nonEnglish}
            />
            <p>
              {number(stats.translated)} translated · {number(stats.pending)} pending
            </p>
          </>
        ) : (
          <p>All active briefs are in English.</p>
        )}
      </div>
    </section>
  )
}
