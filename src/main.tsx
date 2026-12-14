import { Appearance } from './Appearance'
import { SiteMenu, SiteFooter } from './SiteLinks'
import { BrowserTransfer } from './BrowserTransfer'
import { previewKey, evaluate, type Preview } from '../shared/filters'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import '@fontsource/noto-sans-sc/400.css'
import './style.css'
import './verticals.css'
import { verticals, type Vertical } from '../shared/verticals'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect, useRef, useMemo } from 'react'
import {
  Compass,
  Feather,
  Bookmark,
  BriefcaseBusiness,
  Database,
  Sparkles,
  List,
  LayoutGrid,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  SearchCheck,
  SearchX,
  History,
  ArrowUp,
  Search as Lens,
  Globe2,
  Menu,
} from 'lucide-react'
import {
  emptySearch,
  stages,
  stageLabel,
  pageSize,
  type Search,
  type Results,
  type Job,
  type Status,
  type View,
} from '../shared/model'
import { age, api, Dialog, local, number, saveLocal } from './common'
import { Chips, Filters, Finder, JobCard } from './Browse'
import { Detail, Presets, Sources, type Preset, type Change } from './Panels'

import type { Entry } from './useConversations'
import { asJobRef } from './conversations'
const Chat = lazy(() => import('./Chat'))
const catalogs = {
  jobs: {
    title: 'Jobs',
    noun: 'job',
    tracker: 'Applications',
    icon: BriefcaseBusiness,
    initial: { ...emptySearch, workplace: ['Remote'] },
  },
  freelance: {
    title: 'Freelance',
    noun: 'project',
    tracker: 'Pitches',
    icon: Feather,
    initial: { ...emptySearch, vertical: 'freelance' },
  },
} satisfies Record<
  Vertical,
  { title: string; noun: string; tracker: string; icon: typeof Compass; initial: Search }
>
function selectedCatalog(): Vertical {
  return verticals.find((v) => location.hash === '#' + v) ?? 'jobs'
}
const tabs = { Discover: Compass, Saved: Bookmark, Applications: BriefcaseBusiness, Sources: Database }
type Panel = 'menu' | 'presets' | 'mobile' | 'help' | 'detail' | undefined
function App() {
  const [view, setView] = useState<View>('Discover')
  const [criteria, setCriteria] = useState<Search>(() => catalogs[selectedCatalog()].initial)
  const { vertical } = criteria
  const freelance = vertical === 'freelance'
  const { noun, tracker } = catalogs[vertical]
  const [summary, setStatus] = useState<Status>()
  const status = summary?.vertical === vertical ? summary : undefined
  const [results, setResults] = useState<Results>()
  const [resolved, setResolved] = useState<Search>()
  const preview = useRef<Preview | undefined>(undefined)
  const pending = criteria !== resolved
  const projected = useMemo(() => {
    const index = preview.current
    if (!pending || !index || index.key !== previewKey(criteria)) return undefined
    return evaluate(index, criteria)
  }, [criteria, pending])
  const counts = projected ?? (!pending ? results : undefined)
  const [grid, setGrid] = useState(() => local('grid', false))
  const [saved, setSaved] = useState<Preset[]>(() => local('presets', []))
  const [panel, setPanel] = useState<Panel>()
  const [job, setJob] = useState<Job>()
  const [originals, setOriginals] = useState<Set<number>>(() => new Set())
  function reading(id: number) {
    return {
      original: originals.has(id),
      toggle: () =>
        setOriginals((previous) => {
          const next = new Set(previous)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        }),
    }
  }
  const [notice, notify] = useState('')
  const [tick, refresh] = useState(0)
  const [failure, error] = useState(false)
  const [chatEntry, setChatEntry] = useState<Entry>()
  const [chatVisible, setChatVisible] = useState(false)
  function showChat(role?: Job) {
    setChatEntry({ job: role ? asJobRef(role) : undefined })
    setChatVisible(true)
  }
  const anchor = useRef<HTMLDivElement>(null)
  const searches = useRef<Record<Vertical, Search>>({
    jobs: catalogs.jobs.initial,
    freelance: catalogs.freelance.initial,
  })
  const discovering = view === 'Discover'
  useEffect(() => {
    document.title = freelance ? 'Orbilark — Freelance projects' : 'Orbilark — International job search'
  }, [freelance])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 3600)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    let cancelled = false
    let timeout: number
    async function load() {
      try {
        const data = await api<Status>('status?vertical=' + vertical)
        if (cancelled) return
        setStatus(data)
        timeout = window.setTimeout(load, data.syncing ? 2500 : 60000)
      } catch {
        if (!cancelled) {
          notify('Could not connect. Retrying…')
          timeout = window.setTimeout(load, 5000)
        }
      }
    }
    load()
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [tick, vertical])
  useEffect(() => {
    if (view === 'Sources') return
    const request = new AbortController()
    const known = preview.current
    const id = known?.key === previewKey(criteria) ? known.id : ''
    api<Results>('search?preview=1', criteria, 'POST', request.signal, { 'X-Preview': id })
      .then((result) => {
        if (!request.signal.aborted) {
          if (!result.jobs.length && result.total > 0 && criteria.page > 1) {
            setCriteria({ ...criteria, page: 1 })
            return
          }
          if (result.preview) preview.current = result.preview
          setResolved(criteria)
          setResults(result)
          error(false)
        }
      })
      .catch(() => {
        if (!request.signal.aborted) error(true)
      })
    return () => request.abort()
  }, [criteria, view, tick, status?.total, status?.syncing, status?.coverage?.translated])

  function update(partial: Partial<Search>) {
    const value = { ...criteria, page: 1, ...partial }
    if (
      partial.workplace &&
      (partial.exclude?.workplace?.includes('Remote') ||
        (partial.workplace.length > 0 && !partial.workplace.includes('Remote')))
    )
      value.worldwide = false
    if (discovering) searches.current[vertical] = value
    setCriteria(value)
  }
  useEffect(() => {
    function helpShortcut(e: KeyboardEvent) {
      if (
        e.key !== '?' ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.matches('input,textarea,select')))
      )
        return
      e.preventDefault()
      setPanel('help')
    }
    window.addEventListener('keydown', helpShortcut)
    return () => window.removeEventListener('keydown', helpShortcut)
  }, [])
  function close() {
    setPanel(undefined)
    setJob(undefined)
  }
  function show(next: View, search?: Search) {
    const value: Search =
      search ??
      (next === 'Discover'
        ? searches.current[vertical]
        : {
            ...emptySearch,
            vertical,
            sort: 'Updated',
            scope: next === 'Saved' ? 'saved' : 'applications',
          })
    if (view !== next || vertical !== value.vertical) {
      setResults(undefined)
      error(false)
    }
    close()
    if (next === 'Discover') searches.current[value.vertical] = value
    if (selectedCatalog() !== value.vertical) history.pushState(null, '', '#' + value.vertical)
    setCriteria(value)
    setView(next)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function navigate() {
      const target = selectedCatalog()
      if (target !== vertical) {
        setChatVisible(false)
        show('Discover', searches.current[target])
      }
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [vertical, view])
  function apply(value: Search) {
    show(value.scope === 'all' ? 'Discover' : value.scope === 'saved' ? 'Saved' : 'Applications', {
      ...emptySearch,
      ...value,
    })
  }
  function reset() {
    update({ ...emptySearch, vertical, scope: criteria.scope, sort: discovering ? 'Newest' : 'Updated' })
  }
  function page(page: number) {
    update({ page })
    anchor.current?.scrollIntoView()
  }
  async function open(id: number) {
    try {
      setJob(await api<Job>('jobs/' + id))
      setPanel('detail')
    } catch {
      notify('Unable to open this listing.')
    }
  }
  async function patch(id: number, changes: Change) {
    try {
      const changed = await api<Job>('jobs/' + id, changes, 'PATCH')
      setJob((prev) => (prev?.id === id ? changed : prev))
      refresh((n) => n + 1)
      if (!job && changes.saved !== undefined)
        notify(
          changes.saved
            ? freelance
              ? 'Project saved'
              : 'Job saved'
            : 'Removed from saved ' + noun + 's',
        )
      return true
    } catch {
      notify('Could not save your changes. Please retry.')
      return false
    }
  }
  async function sync() {
    try {
      const res = await api<{ started: boolean }>('sync', {})
      notify(res.started ? 'Refreshing due sources…' : 'No sources are due for a refresh.')
      refresh((n) => n + 1)
    } catch {
      notify('Could not start sync. Please retry.')
    }
  }
  const links = {
    help: () => setPanel('help'),
    sources: () => show('Sources'),
    presets: () => setPanel('presets'),
  }
  const filters = (
    <Filters
      key={vertical}
      labels={preview.current?.key === previewKey(criteria) ? preview.current.labels : undefined}
      filters={criteria}
      update={update}
      facets={counts?.facets ?? results?.facets}
      reset={reset}
      status={status}
    />
  )
  const total = counts?.total ?? 0
  const imported = status?.sources.filter((s) => s.listed > 0).length || 0
  const languages = Object.keys(status?.coverage?.languages ?? {}).length
  const updated = status?.sources
    .map((s) => s.lastSuccess || '')
    .sort()
    .at(-1)
  const first = status?.total === 0 && status.syncing
  const blank =
    status &&
    !total &&
    ((view === 'Saved' && !status.saved) || (view === 'Applications' && !status.applications))
  const emptyLabel = blank
    ? view === 'Saved'
      ? 'No saved ' + noun + 's yet'
      : 'No ' + tracker.toLowerCase() + ' yet'
    : first
      ? 'Fetching listings…'
      : !status?.total
        ? 'No ' + noun + 's indexed yet'
        : 'No matching ' + noun + 's'
  return (
    <>
      <a
        className="skip"
        href="#content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        Skip to content
      </a>
      <header className="topline">
        <div className="wrap header">
          <button className="brand" onClick={() => show('Discover', catalogs[vertical].initial)}>
            <img alt="" src="/orbilark.svg" />
            Orbilark
          </button>
          <div className="catalogs" role="group" aria-label="Opportunity type">
            {verticals.map((key) => {
              const { icon: Icon, title } = catalogs[key]
              return (
                <button
                  key={key}
                  aria-pressed={key === vertical}
                  onClick={() => show('Discover', searches.current[key])}
                >
                  <Icon size={16} />
                  {title}
                </button>
              )
            })}
          </div>
          <nav aria-label="Workspace">
            {(Object.keys(tabs) as View[]).map((name) => {
              const Icon = tabs[name]
              return (
                <button
                  key={name}
                  onClick={() => show(name)}
                  aria-current={view === name ? 'page' : undefined}
                >
                  <Icon size={18} />
                  {name === 'Applications' ? tracker : name}
                  {name === 'Saved' && !!status?.saved && (
                    <span aria-hidden className="counter">
                      {status.saved}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
          <div className="actions">
            <Appearance />
            <button className="assistant" aria-label="Ask Orbilark" onClick={() => showChat()}>
              <Sparkles size={17} />
              <span>Ask Orbilark</span>
            </button>
            <button
              className="icon site-toggle"
              title="Menu"
              aria-label="Menu"
              aria-haspopup="dialog"
              onClick={() => setPanel('menu')}
            >
              <Menu size={21} />
            </button>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1} className={'wrap ' + vertical}>
        {view === 'Sources' && !status && (
          <div role="status" className="skeleton">
            Loading sources…
          </div>
        )}
        {view === 'Sources' ? (
          status && (
            <Sources
              status={status}
              sync={sync}
              browse={(id, mode) =>
                show('Discover', {
                  ...emptySearch,
                  vertical,
                  source: [id],
                  workplace: mode === 'listed' ? [] : ['Remote'],
                  worldwide: mode === 'worldwide',
                })
              }
            />
          )
        ) : (
          <>
            <section className={discovering ? 'hero' : 'collection'}>
              {discovering ? (
                <div className="sky-copy">
                  <h1>
                    {freelance ? 'Pitch your' : 'Find work'}{' '}
                    <span>
                      {freelance ? 'next project' : 'beyond borders'}
                      <span className="sun-stop">.</span>
                    </span>
                  </h1>
                  <p>
                    {first ? (
                      'Building your index…'
                    ) : status?.total ? (
                      <>
                        <b>
                          {number(status.total)} {noun}
                          {status.total === 1 ? '' : 's'}
                        </b>{' '}
                        across{' '}
                        <b>
                          {number(imported)} {imported === 1 ? 'source' : 'sources'}
                        </b>
                        {freelance ? (
                          languages > 0 && (
                            <span>
                              {' '}
                              in {number(languages)} {languages === 1 ? 'language' : 'languages'}
                            </span>
                          )
                        ) : (
                          <span> worldwide</span>
                        )}
                      </>
                    ) : freelance ? (
                      'Find a brief and pitch your services'
                    ) : (
                      'Search international jobs by role, skill or country'
                    )}
                  </p>
                </div>
              ) : (
                <div className="collection-title">
                  <h1>{view === 'Saved' ? 'Saved ' + noun + 's' : tracker}</h1>
                  <p>
                    {view === 'Saved'
                      ? 'Revisit your shortlist and add private notes.'
                      : freelance
                        ? 'Track proposals from first pitch to signed work.'
                        : 'Track each role from application to offer.'}
                  </p>
                </div>
              )}
              {!blank && (
                <Finder key={vertical + view} filters={criteria} update={update} status={status} />
              )}
              {discovering && (
                <div className="suggestions" role="group" aria-label="Suggested searches">
                  <span>Try</span>
                  {(freelance
                    ? ['Illustration', 'WordPress', 'Translation', 'Video editing']
                    : ['Data analyst', 'Python', 'Product design', 'Machine learning']
                  ).map((q) => (
                    <button key={q} onClick={() => update({ q, sort: 'Relevance' })}>
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </section>
            {view === 'Applications' && !blank && (
              <div
                role="group"
                aria-label={tracker + ' by stage before search filters'}
                className="steps"
              >
                {(['', ...stages] as const).map((stage) => (
                  <button
                    key={stage}
                    onClick={() => update({ stage })}
                    aria-pressed={criteria.stage === stage}
                    data-stage={stage}
                  >
                    <span>{stage ? stageLabel(vertical, stage) : 'All stages'}</span>
                    <strong>
                      {number((stage ? status?.stageCounts?.[stage] : status?.applications) ?? 0)}
                    </strong>
                  </button>
                ))}
              </div>
            )}
            <div className={blank ? 'workspace is-empty' : 'workspace'} ref={anchor}>
              <div className="sidebar">{filters}</div>
              <div className="listings">
                <div className="result-tools">
                  <div className="titlebar">
                    <h2 aria-live="polite">
                      {!counts ? 'Searching…' : number(total) + ' ' + noun + (total === 1 ? '' : 's')}
                      {counts && <span> found</span>}
                    </h2>
                    <button
                      className="icon mobile"
                      aria-label="Filters"
                      onClick={() => setPanel('mobile')}
                    >
                      <SlidersHorizontal size={16} /> <span>Filters</span>
                    </button>
                    <div className="controls">
                      <label className="sort">
                        <span>Sort by</span>
                        <select
                          aria-label="Sort by"
                          value={criteria.sort}
                          onChange={(e) => update({ sort: e.target.value as Search['sort'] })}
                        >
                          <option value="Newest">Newest</option>
                          <option>Relevance</option>
                          <option>Company</option>
                          {!discovering && <option>Updated</option>}
                        </select>
                        <ChevronDown size={16} />
                      </label>
                      <div className="view-switch">
                        {[List, LayoutGrid].map((Icon, i) => (
                          <button
                            key={i}
                            className="icon"
                            aria-label={i ? 'Grid view' : 'List view'}
                            aria-pressed={grid === !!i}
                            onClick={() => {
                              setGrid(!!i)
                              saveLocal('grid', !!i)
                            }}
                          >
                            <Icon size={18} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="refine">
                    <Chips filters={criteria} status={status} update={update} />
                    <button
                      className="text presets"
                      aria-label={saved.length ? 'Saved searches' : 'Save search'}
                      title={saved.length ? 'Saved searches' : 'Save search'}
                      onClick={() => setPanel('presets')}
                    >
                      <SearchCheck size={18} />
                      <span>{saved.length ? 'Saved searches' : 'Save search'}</span>
                    </button>
                  </div>
                </div>
                {failure ? (
                  <div role="alert" className="empty">
                    <h3>Search is unavailable</h3>
                    <button className="secondary" onClick={() => refresh((t) => t + 1)}>
                      Retry
                    </button>
                  </div>
                ) : !results || (!counts && pending) ? (
                  <div className="skeleton" aria-label="Searching jobs" role="status" />
                ) : !total ? (
                  <div className="empty">
                    <div className="empty-icon">
                      {blank ? (
                        view === 'Saved' ? (
                          <Bookmark size={28} />
                        ) : (
                          <BriefcaseBusiness size={28} />
                        )
                      ) : (
                        <SearchX size={28} />
                      )}
                    </div>
                    <h3>{emptyLabel}</h3>
                    <p>
                      {blank
                        ? view === 'Saved'
                          ? 'Use the bookmark button on a listing to save it here.'
                          : freelance
                            ? 'Open a project and mark your pitch as sent to track it here.'
                            : 'Open a job and set its application status to track it here.'
                        : first
                          ? 'Listings will appear here as your feeds finish.'
                          : !status?.total
                            ? 'Check source availability and sync settings.'
                            : 'Try a different keyword or broaden your filters.'}
                    </p>
                    <button
                      className="secondary"
                      onClick={() =>
                        blank ? show('Discover') : !status?.total ? show('Sources') : reset()
                      }
                    >
                      {blank
                        ? 'Discover ' + noun + 's'
                        : !status?.total
                          ? 'View sources'
                          : 'Clear filters'}
                    </button>
                  </div>
                ) : (
                  <div aria-busy={pending} inert={pending} className={'cards ' + (grid ? 'grid' : '')}>
                    {results.jobs.map((j) => (
                      <JobCard
                        key={j.id}
                        job={j}
                        reading={reading(j.id)}
                        open={() => open(j.id)}
                        save={() => patch(j.id, { saved: !j.saved })}
                      />
                    ))}
                  </div>
                )}
                {!failure && total > pageSize && (
                  <div className="pages">
                    <button
                      className="secondary"
                      disabled={criteria.page === 1}
                      onClick={() => page(criteria.page - 1)}
                    >
                      <ChevronLeft size={16} />
                      Previous
                    </button>
                    {criteria.page} / {Math.ceil(total / pageSize)}
                    <button
                      className="secondary"
                      disabled={criteria.page * pageSize >= total}
                      onClick={() => page(criteria.page + 1)}
                    >
                      Next
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
                <div className="results-end">
                  <button className="sync-status" onClick={() => show('Sources')}>
                    <History size={15} />
                    {status?.syncing
                      ? 'Refreshing feeds…'
                      : updated
                        ? 'Last sync ' + age(updated).toLowerCase()
                        : 'Check sources'}
                  </button>
                  {!!total && (
                    <button className="sync-status" onClick={() => window.scrollTo(0, 0)}>
                      Back to top <ArrowUp size={15} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
      <SiteFooter
        {...links}
        home={() => show('Discover', catalogs.jobs.initial)}
        freelance={() => show('Discover', catalogs.freelance.initial)}
      />
      {panel === 'menu' && <SiteMenu {...links} close={close} />}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
      {panel === 'detail' && job && (
        <Detail
          job={job}
          reading={reading(job.id)}
          close={close}
          patch={(fields) => patch(job.id, fields)}
          ask={() => showChat(job)}
        />
      )}
      {panel === 'mobile' && (
        <Dialog title="Filters" close={close}>
          <div className="scroll">{filters}</div>
          <div className="footbar">
            <button className="primary" onClick={close}>
              {counts ? 'Show ' + number(total) + ' ' + noun + (total === 1 ? '' : 's') : 'Searching…'}
            </button>
          </div>
        </Dialog>
      )}
      {panel === 'presets' && (
        <Presets
          items={saved}
          apply={apply}
          change={(items) => {
            setSaved(items)
            saveLocal('presets', items)
          }}
          filters={criteria}
          close={close}
        />
      )}
      {chatEntry && (
        <Suspense
          fallback={
            <div role="status" className="toast">
              Opening Ask Orbilark…
            </div>
          }
        >
          <Chat
            entry={chatEntry}
            reading={reading}
            visible={chatVisible}
            filters={criteria}
            assistant={status?.assistant}
            close={() => setChatVisible(false)}
            apply={(value) => {
              setChatVisible(false)
              apply(value)
            }}
            patch={patch}
          />
        </Suspense>
      )}
      {panel === 'help' && (
        <Dialog title="Search tips" kind="popup" close={close}>
          <div className="scroll tips">
            <BrowserTransfer />
            <h3>
              <SlidersHorizontal size={18} /> Filter by exception
            </h3>
            <p>
              Choose Select all in a group and uncheck anything to exclude it. New options are included
              automatically. Clear removes the group’s restrictions. Specialty looks at the role or
              deliverable in the title.
            </p>
            {freelance && (
              <>
                <h3>
                  <Feather size={18} /> Contacting clients
                </h3>
                <p>
                  Choose Direct only to find email, message, reply and client form options. Platform
                  proposals may require an account and fees. Open the original brief for instructions.
                  Verify the client, payment milestones and usage rights before starting. Pitch status
                  stays private.
                </p>
                <h3>
                  <Globe2 size={18} /> Markets and languages
                </h3>
                <p>
                  A market identifies the client’s country or the region a board serves. Check Work
                  eligibility separately. Search in English or the original language, then use Show
                  original to check the client’s wording before pitching.
                </p>
              </>
            )}
            <h3>
              <Lens size={18} /> Search shortcuts
            </h3>
            <p>
              Press <kbd>/</kbd> to focus the search box. Search titles, descriptions, skills and
              companies. Try <b>Python WFH</b> for remote Python jobs or <b>designer WFE</b> for
              worldwide design roles.
            </p>
            <h3>
              <Globe2 size={18} /> Eligibility
            </h3>
            <p>
              Choose a country to include both explicitly named locations and worldwide roles.
              Region-only listings are searchable by keyword, such as EMEA.
            </p>
            <p>
              Worldwide labels come from listings. Check time zone, residency and work authorization
              requirements with the employer.
            </p>
            <h3>
              <Sparkles size={18} /> Get advice
            </h3>
            <p>Ask Orbilark to search your results or open a job for application advice.</p>
          </div>
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
