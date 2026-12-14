import { groups, selection, selectGroup, type Choice, type Preview } from '../shared/filters'
import { Minus } from 'lucide-react'
import { contacts, contactLabels, type Contact } from '../shared/verticals'
import { useState, useEffect, useRef } from 'react'
import {
  SlidersHorizontal,
  Mail,
  MessageSquare,
  Reply,
  ClipboardPen,
  ChevronDown,
  X,
  Search as Lens,
  MapPin,
  Laptop,
  Banknote,
  Globe2,
  BriefcaseBusiness,
  Check,
  ChevronUp,
} from 'lucide-react'
import { stageLabel, type Search, type Results, type Job, type Status } from '../shared/model'
import { number, age, Mark, Save, SourceLink } from './common'
import { briefText, BriefLanguage, languageName, type Reading } from './BriefLanguage'
const contactIcons = {
  Platform: BriefcaseBusiness,
  Email: Mail,
  Message: MessageSquare,
  Reply,
  Form: ClipboardPen,
}
function ContactMethod({ channel }: { channel: Contact }) {
  const Icon = contactIcons[channel]
  return (
    <>
      <Icon size={15} />
      {contactLabels[channel]}
    </>
  )
}
type Update = (x: Partial<Search>) => void

// Keep saved filters visible even after all matching projects have closed.
function choices(options: string[], selected: string, label = (value: string) => value) {
  return [...new Set([...options, selected].filter(Boolean))]
    .sort((a, b) => label(a).localeCompare(label(b), 'en'))
    .map((value) => (
      <option key={value} value={value}>
        {label(value)}
      </option>
    ))
}

export function Finder({
  filters,
  update,
  status,
}: {
  filters: Search
  update: Update
  status?: Status
}) {
  const freelance = filters.vertical === 'freelance'
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      if (
        e.key !== '/' ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.matches('input, textarea, select'))
      )
        return
      e.preventDefault()
      input.current?.focus()
      input.current?.select()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])
  const [query, write] = useState(filters.q)
  useEffect(() => {
    write(filters.q)
  }, [filters.q])
  const place = freelance ? 'market' : 'country'
  return (
    <form
      className="finder"
      onSubmit={(e) => {
        e.preventDefault()
        update({ q: query.trim(), sort: query.trim() ? 'Relevance' : filters.sort })
      }}
    >
      <div className="query">
        <Lens size={21} />
        <input
          ref={input}
          aria-keyshortcuts="/"
          aria-label={freelance ? 'Search projects' : 'Search jobs'}
          type="search"
          maxLength={200}
          value={query}
          onChange={(e) => write(e.target.value)}
          placeholder={freelance ? 'Project, skill or client' : 'Job title, skill or company'}
        />
        {!query && <kbd aria-hidden="true">/</kbd>}
      </div>
      <div className="country">
        {freelance ? <Globe2 size={20} /> : <MapPin size={20} />}
        <select
          aria-label={freelance ? 'Project market' : 'Country'}
          title={
            freelance
              ? 'Market served by the source or client. Check work eligibility separately.'
              : undefined
          }
          value={filters[place]}
          onChange={(e) => {
            update({
              ...selectGroup(filters, place, e.target.value ? [e.target.value] : []),
              q: query.trim(),
            })
          }}
        >
          <option value="">
            {filters.include?.[place]?.length
              ? filters.include[place]!.length + ' selected'
              : filters.exclude?.[place]?.length
                ? filters.exclude[place]!.length + ' excluded'
                : freelance
                  ? 'All markets'
                  : 'All countries'}
          </option>
          {choices(
            freelance ? Object.keys(status?.coverage?.markets ?? {}) : (status?.countries ?? []),
            filters[place],
          )}
        </select>
        <ChevronDown size={16} />
      </div>
      <button className="primary" aria-label={freelance ? 'Search projects' : 'Search jobs'}>
        Search<span>{freelance ? ' projects' : ' jobs'}</span>
      </button>
    </form>
  )
}

const labels: Record<Choice, string> = {
  workplace: 'Work mode',
  employment: 'Job type',
  seniority: 'Experience level',
  category: 'Category',
  specialty: 'Specialty',
  source: 'Source',
  contact: 'Contact method',
  language: 'Original language',
  country: 'Work eligibility',
  market: 'Project market',
}
const fixed: Partial<Record<Choice, readonly string[]>> = {
  workplace: ['Remote', 'Hybrid', 'On-site', 'Unspecified'],
  employment: [
    'Full-time',
    'Part-time',
    'Contract',
    'Freelance',
    'Internship',
    'Temporary',
    'Volunteer',
    'Unspecified',
  ],
  seniority: [
    'Internship',
    'Junior',
    'Mid-level',
    'Senior',
    'Lead',
    'Manager',
    'Director',
    'Executive',
    'Unspecified',
  ],
  contact: contacts,
}
const dates = new Map([
  [0, 'Any time'],
  [1, 'Last 24 hours'],
  [3, 'Last 3 days'],
  [7, 'Last 7 days'],
  [14, 'Last 14 days'],
  [30, 'Last 30 days'],
])
function display(key: Choice, value: string, status?: Status) {
  if (key === 'source') return status?.sources.find((s) => s.id === value)?.name || value
  if (key === 'language') return languageName(value)
  if (key === 'contact') return contactLabels[value as Contact] || value
  return value
}
function ChoiceGroup({
  field,
  filters,
  update,
  counts,
  status,
  values,
}: {
  field: Choice
  filters: Search
  update: Update
  counts?: Record<string, number>
  status?: Status
  values?: string[]
}) {
  const [expanded, expand] = useState(false)
  const [query, write] = useState('')
  const { included, excluded } = selection(filters, field)
  const options = new Set([
    ...(fixed[field] ?? values ?? Object.keys(counts ?? {})),
    ...included,
    ...(excluded ?? []),
  ])
  const name = (v: string) => display(field, v, status)
  const list = [...options].filter(Boolean)
  if (!fixed[field]) list.sort((a, b) => name(a).localeCompare(name(b)))
  const checked = (v: string) => (excluded ? !excluded.includes(v) : included.includes(v))
  const text = query.trim().toLowerCase()
  const found = text ? list.filter((x) => (name(x) + ' ' + x).toLowerCase().includes(text)) : list
  const visible = found.filter(
    (x, i) => expanded || text || i < 5 || (excluded ? excluded.includes(x) : checked(x)),
  )
  const use = (values: string[], except = false) => update(selectGroup(filters, field, values, except))
  const enabled = excluded !== undefined || included.length > 0
  const all = excluded?.length === 0
  const partial = enabled && !all
  const label = labels[field]
  const closed = ['source', 'country', 'language', 'market'].includes(field)
  return (
    <details className="choice-group" open={!closed || enabled}>
      <summary>
        {label}
        <ChevronDown size={16} />
      </summary>
      <div className="choice-actions">
        <label className="check">
          <input
            type="checkbox"
            aria-label={'Select all ' + label}
            checked={all}
            ref={(node) => {
              if (node) node.indeterminate = partial
            }}
            onChange={() => use([], !all)}
          />
          <span className="box">
            {partial ? <Minus size={13} /> : <Check size={13} strokeWidth={3} />}
          </span>
          <span>Select all</span>
        </label>
        {enabled && (
          <button className="text" aria-label={'Clear ' + label} onClick={() => use([])}>
            Clear
          </button>
        )}
      </div>
      {(list.length > 12 || text) && (
        <input
          className="source-search"
          type="search"
          placeholder={field === 'source' ? 'Find a source' : 'Search ' + label.toLowerCase()}
          aria-label={field === 'source' ? 'Find a source' : 'Search ' + label.toLowerCase()}
          value={query}
          onChange={(e) => write(e.target.value)}
        />
      )}
      {visible.map((x) => {
        const on = checked(x)
        const toggle = (a: string[]) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x])
        return (
          <label className="check" key={x}>
            <input
              type="checkbox"
              aria-label={name(x)}
              checked={on}
              onChange={() => use(toggle(excluded ?? included), excluded !== undefined)}
            />
            <span className="box">
              <Check size={13} strokeWidth={3} />
            </span>
            <span>{name(x)}</span>
            {field !== 'country' && <small>{number(counts?.[x] ?? 0)}</small>}
          </label>
        )
      })}
      {!visible.length && <small>No matching options</small>}
      {list.length > 5 && !text && (
        <button className="text more" onClick={() => expand(!expanded)}>
          {expanded ? (
            <>
              Show less <ChevronUp size={14} />
            </>
          ) : (
            <>
              Show all {list.length} <ChevronDown size={14} />
            </>
          )}
        </button>
      )}
      {field === 'country' && (
        <p className="filter-help">
          Choosing countries includes worldwide listings. Excluding a country removes listings naming it.
        </p>
      )}
      {field === 'language' && (
        <p className="filter-help">Briefs appear in English when a translation is available.</p>
      )}
      {field === 'market' && (
        <p className="filter-help">
          Market describes the client, project or board. Check eligibility separately.
        </p>
      )}
    </details>
  )
}
export function Filters({
  filters,
  facets,
  status,
  update,
  reset,
  labels: available,
}: {
  filters: Search
  facets?: Results['facets']
  status?: Status
  update: Update
  reset: () => void
  labels?: Preview['labels']
}) {
  const fields: Choice[] =
    filters.vertical === 'freelance'
      ? ['contact', 'category', 'specialty', 'language', 'market', 'country', 'workplace', 'source']
      : ['workplace', 'category', 'specialty', 'employment', 'seniority', 'country', 'source']
  return (
    <aside>
      <div className="filter-title">
        <h3>
          <SlidersHorizontal size={18} />
          Filters
        </h3>
        <button className="text" onClick={reset}>
          Reset all
        </button>
      </div>
      {fields.map((key) => (
        <div className="filter-group" key={key}>
          <ChoiceGroup
            field={key}
            filters={filters}
            update={update}
            status={status}
            counts={key === 'country' ? undefined : facets?.[key]}
            values={
              key === 'country'
                ? status?.countries
                : key === 'source'
                  ? status?.sources.map((s) => s.id)
                  : available?.[key]
            }
          />
          {key === 'workplace' && (
            <details open>
              <summary>
                Date posted <ChevronDown size={16} />
              </summary>
              <select
                className="field"
                value={filters.days}
                aria-label="Date posted"
                onChange={(e) => update({ days: +e.target.value })}
              >
                {[...dates].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </details>
          )}
        </div>
      ))}
    </aside>
  )
}

export function Chips({
  filters,
  status,
  update,
}: {
  filters: Search
  status?: Status
  update: Update
}) {
  const items: [string, Partial<Search>][] = []
  if (filters.q) items.push([filters.q, { q: '' }])
  if (filters.days) items.push([dates.get(filters.days)!, { days: 0 }])
  for (const key of [...groups, 'country'] as const) {
    const { included, excluded } = selection(filters, key)
    const active = excluded ?? included
    if (active.length > 3) {
      items.push([
        labels[key] + ' · ' + active.length + (excluded ? ' excluded' : ' selected'),
        selectGroup(filters, key, []),
      ])
    } else
      for (const value of active)
        items.push([
          (excluded ? 'Except ' : '') +
            display(key, value, status) +
            (key === 'market' ? ' market' : ''),
          selectGroup(
            filters,
            key,
            active.filter((x) => x !== value),
            excluded !== undefined,
          ),
        ])
  }
  return (
    <div className="chips">
      {items.map(([name, patch], i) => (
        <button key={i} className="chip on" onClick={() => update(patch)} aria-label={'Remove ' + name}>
          <span>{name}</span>
          <X size={14} />
        </button>
      ))}
      {filters.vertical === 'freelance' && (
        <button
          className={'chip ' + (filters.direct ? 'on' : '')}
          aria-pressed={filters.direct}
          title="Include email, direct messages, public replies and client forms. Exclude platform proposals."
          onClick={() => update({ ...selectGroup(filters, 'contact', []), direct: !filters.direct })}
        >
          <MessageSquare size={15} /> Direct only{filters.direct && <X size={14} />}
        </button>
      )}
      <button
        className={'chip ' + (filters.worldwide ? 'on' : '')}
        aria-pressed={filters.worldwide}
        onClick={() =>
          update({
            worldwide: !filters.worldwide,
            ...(!filters.worldwide ? selectGroup(filters, 'workplace', ['Remote']) : {}),
          })
        }
      >
        <Globe2 size={15} />
        Worldwide only{filters.worldwide && <X size={14} />}
      </button>
      <button
        className={'chip ' + (filters.salary ? 'on' : '')}
        aria-pressed={filters.salary}
        onClick={() => update({ salary: !filters.salary })}
      >
        <Banknote size={16} />
        {filters.vertical === 'freelance' ? 'Budget listed' : 'Salary listed'}
        {filters.salary && <X size={14} />}
      </button>
    </div>
  )
}

export function JobCard({
  job,
  open,
  save,
  reading,
}: {
  job: Job
  open: () => void
  save: () => void
  reading: Reading
}) {
  const text = briefText(job, reading.original)
  const location = job.reviewLocation
    ? 'Worldwide · Check restrictions'
    : job.worldwide
      ? 'Worldwide'
      : job.countries.length > 2
        ? job.countries[0] + ' +' + (job.countries.length - 1) + ' more'
        : job.location
            .replace(/^remote[, /|–—-]+|[, /|–—-]+remote$/gi, '')
            .replace(/^worldwide, worldwide$/i, 'Worldwide')
  const meta = [job.contact ? job.category : job.employment, job.seniority].filter(
    (x) => x !== 'Unspecified',
  )
  const tags = [
    ...new Set([...meta, ...job.tags.filter((x) => x !== job.workplace && x !== job.category)]),
  ].slice(0, 4)
  return (
    <article className={job.contact ? 'job project' : 'job'}>
      <div className="job-head">
        <Mark name={job.company} />
        <div className="job-title">
          <h3>
            <button onClick={open} className="job-link" dir="auto" lang={text.language}>
              {text.title}
            </button>
          </h3>
          <div className="job-info">
            <span className="company">{job.company}</span>
            {job.market && (
              <span className="place" title="Project market">
                <Globe2 size={15} />
                {job.market} market
              </span>
            )}
            {job.contact && <BriefLanguage job={job} reading={reading} />}
            {location && location.toLowerCase() !== 'remote' && (
              <span
                className={'place' + (job.reviewLocation ? ' eligibility-check' : '')}
                title={job.location}
              >
                {job.worldwide ? <Globe2 size={15} /> : <MapPin size={15} />}
                <span>{location}</span>
              </span>
            )}
            {job.salary && (
              <span className="pay" title={job.salary}>
                <Banknote size={16} />
                <span>{job.salary}</span>
              </span>
            )}
          </div>
        </div>
        <span className="when" title={job.postedAt || 'Date unavailable'}>
          {age(job.postedAt)}
        </span>
        <Save job={job} onClick={save} />
      </div>
      {job.contact && text.description && (
        <p className="project-preview" dir="auto" lang={text.language}>
          {text.description.slice(0, 320)}
        </p>
      )}
      <div className="job-foot">
        <div className="tags">
          {!job.active && <span className="badge closed">Closed</span>}
          {job.stage && <span className="badge stage">{stageLabel(job.vertical, job.stage)}</span>}
          {job.contact && (
            <span className="badge contact">
              <ContactMethod channel={job.contact} />
            </span>
          )}
          {job.workplace !== 'Unspecified' && (
            <span className={'badge mode ' + job.workplace}>
              {job.workplace === 'Remote' ? <Laptop size={14} /> : <BriefcaseBusiness size={13} />}
              {job.workplace}
            </span>
          )}
          {tags.map((t) => (
            <span className="badge" key={t}>
              {t}
            </span>
          ))}
          {!tags.length && <span className="badge">{job.category}</span>}
        </div>
        <SourceLink job={job} />
      </div>
    </article>
  )
}
