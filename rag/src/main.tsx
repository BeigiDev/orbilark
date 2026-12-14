import { createRoot } from 'react-dom/client'
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  ArrowDown,
  BookOpen,
  BriefcaseBusiness,
  Handshake,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  Copy,
  Database,
  Download,
  Ellipsis,
  FileText,
  Globe2,
  Layers,
  LibraryBig,
  LoaderCircle,
  LockKeyhole,
  MapPinned,
  MessageSquare,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Square,
  Trash2,
} from 'lucide-react'
import { requestsProjects, isListingScope } from '../shared/model'
import type { Chat, ChatSummary, DocumentInfo, Ask, Citation, Status, Scope } from '../shared/model'
import { api, asText, copy, date, Dialog, external, fmt, problem } from './common'
import { Answer, SourceList, type Inspect } from './Evidence'
import { Library, Options, scopeValue } from './Library'
import { Appearance } from './Appearance'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import '@fontsource/noto-sans-sc/400.css'
import './style.css'

type Modal = 'library' | 'add' | 'settings' | 'sources' | 'manage' | 'delete'
const isSmall = () => matchMedia('(max-width: 760px)').matches
const dashboard = external(import.meta.env.VITE_JOBS_URL)

function download(chat: Chat) {
  const text = [
    chat.title,
    ...chat.messages.map(
      (m) => (m.role === 'user' ? 'You' : 'Atlas') + ' · ' + date(m.at) + '\n' + asText(m),
    ),
  ].join('\n\n')
  const link = document.createElement('a')
  link.download = 'Atlas-' + chat.id + '.txt'
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Atlas() {
  const [status, setStatus] = useState<Status>()
  const [documents, setDocuments] = useState<DocumentInfo[]>([])
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [chat, setChat] = useState<Chat>()
  const [loading, setLoading] = useState(false)
  const [small, setSmall] = useState(isSmall)
  const [history, showHistory] = useState(() => !isSmall())
  const [query, filter] = useState('')
  const [modal, open] = useState<Modal>()
  const [target, manage] = useState<ChatSummary>()
  const [title, rename] = useState('')
  const [source, evidence] = useState<{ sources: Citation[]; initial: number }>()
  const [scope, setScope] = useState<Scope>('all')
  const [localOnly, setLocal] = useState(false)
  const [limit, setLimit] = useState(6)
  const [draft, write] = useState('')
  const [pending, send] = useState<Ask>()
  const [failed, setFailure] = useState<{ ask: Ask; reason: string }>()
  const [error, warn] = useState('')
  const [notice, notify] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const request = useRef<AbortController | null>(null)
  const drafts = useRef(new Map<number, string>())
  const initialized = useRef(false)
  const follow = useRef(true)
  const refreshID = useRef(0)
  const busy = !!pending || loading
  const local = status?.provider === 'Local' || localOnly
  const scopeName =
    typeof scope === 'number'
      ? documents.find((d) => d.id === scope)?.title
      : scope === 'all'
        ? 'All sources'
        : scope === 'jobs'
          ? 'Orbilark jobs'
          : scope === 'freelance'
            ? 'Freelance'
            : 'All documents'
  const unavailable = !scopeName
  const answerMode = !status ? (error ? 'Offline' : 'Connecting') : local ? 'Local search' : status.model
  const inspect = useCallback<Inspect>((sources, initial) => {
    evidence({ sources, initial })
    open('sources')
  }, [])
  function dismiss() {
    open(undefined)
    notify('')
  }
  function focus() {
    setTimeout(() => {
      if (matchMedia('(pointer: fine)').matches) input.current?.focus()
    }, 1)
  }
  const navButton = useRef<HTMLButtonElement>(null)
  const closeNav = useRef<HTMLButtonElement>(null)
  function showPanel() {
    showHistory(!history)
    requestAnimationFrame(() => (history ? navButton : closeNav).current?.focus())
  }
  async function refresh() {
    const token = ++refreshID.current
    try {
      const [s, docs, list] = await Promise.all([
        api<Status>('status'),
        api<DocumentInfo[]>('documents'),
        api<ChatSummary[]>('chats'),
      ])
      if (token !== refreshID.current) return
      if (!initialized.current) {
        setScope(s.jobs ? 'jobs' : s.freelance ? 'freelance' : 'all')
        setLocal(!s.jobs && !s.freelance)
        initialized.current = true
      }
      setStatus(s)
      setDocuments(docs)
      setChats(list)
      warn('')
    } catch (e) {
      if (token === refreshID.current) warn(problem(e))
    }
  }
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 15000)
    const resize = () => {
      setSmall(isSmall())
      showHistory(!isSmall())
    }
    const mq = matchMedia('(max-width: 760px)')
    mq.addEventListener('change', resize)
    const key = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !document.querySelector('dialog[open]') &&
        isSmall() &&
        closeNav.current
      ) {
        showHistory(false)
        requestAnimationFrame(() => navButton.current?.focus())
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(timer)
      mq.removeEventListener('change', resize)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 3200)
    return () => clearTimeout(id)
  }, [notice])
  useLayoutEffect(() => {
    const el = input.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = Math.min(el.scrollHeight, 160) + 'px'
    }
  }, [draft, !!chat, !!pending])
  useLayoutEffect(() => {
    const el = feed.current
    if (!el || !follow.current) return
    const answer = el.querySelector<HTMLElement>('article:last-child')
    if (answer && !pending && !failed) el.scrollTop = answer.offsetTop - 15
    else el.scrollTop = el.scrollHeight
  }, [chat?.messages, pending, failed])
  function move(next?: Chat, scopeChoice?: Scope) {
    drafts.current.set(chat?.id || 0, draft)
    write(next ? drafts.current.get(next.id) || '' : chat ? drafts.current.get(0) || '' : '')
    const last = next?.messages.at(-1)
    setChat(next)
    setFailure(undefined)
    setScrolled(false)
    follow.current = true
    setScope(
      scopeChoice ?? last?.scope ?? (status?.jobs ? 'jobs' : status?.freelance ? 'freelance' : 'all'),
    )
    if (last) setLocal(last.localOnly || !isListingScope(last.scope))
    else if (
      scopeChoice !== undefined ? !isListingScope(scopeChoice) : !status?.jobs && !status?.freelance
    )
      setLocal(true)
    dismiss()
    if (isSmall()) showHistory(false)
    focus()
  }
  async function select(id: number) {
    if (busy) return
    setLoading(true)
    try {
      move(await api<Chat>('chats/' + id))
    } catch (e) {
      notify(problem(e))
      void refresh()
    } finally {
      setLoading(false)
    }
  }
  async function modify(patch?: { title?: string; pinned?: boolean }) {
    if (!target || busy) return
    setLoading(true)
    try {
      const change = await api<ChatSummary>('chats/' + target.id, patch, patch ? 'PATCH' : 'DELETE')
      if (chat?.id === target.id) {
        if (patch) setChat({ ...chat, ...change })
        else move()
      }
      if (!patch) drafts.current.delete(target.id)
      dismiss()
      await refresh()
    } catch (e) {
      notify(problem(e))
    } finally {
      setLoading(false)
    }
  }
  function options(item: ChatSummary) {
    manage(item)
    rename(item.title)
    open('manage')
  }
  async function submit(ask: Ask) {
    if (request.current || !ask.message.trim() || loading) return
    const controller = new AbortController()
    request.current = controller
    setFailure(undefined)
    send(ask)
    follow.current = true
    if (draft.trim() === ask.message) write('')
    if (isSmall()) input.current?.blur()
    try {
      const result = await api<Chat>('chat', ask, 'POST', controller.signal)
      setChat(result)
      if (!ask.chatId) drafts.current.delete(0)
      void refresh()
    } catch (e) {
      setFailure({ ask, reason: controller.signal.aborted ? 'Response stopped.' : problem(e) })
    } finally {
      request.current = null
      send(undefined)
      focus()
    }
  }
  function ask(message: string, regenerate = false) {
    if (unavailable || busy || !status) return
    const requested = !regenerate && scope === 'jobs' && requestsProjects(message) ? 'freelance' : scope
    if (requested !== scope) setScope(requested)
    void submit({
      message: message.trim(),
      chatId: chat?.id,
      scope: requested,
      localOnly: local,
      limit,
      regenerate,
    })
  }
  const editing = pending?.regenerate
  const messages = (editing ? chat?.messages.slice(0, -2) : chat?.messages) || []
  const welcome = !chat && !pending && !failed
  const list = chats
    .filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.updated) - Date.parse(a.updated))
  const jobs = !!status?.jobs && (scope === 'all' || scope === 'jobs')
  const projects = !!status?.freelance && (scope === 'all' || scope === 'freelance')
  const empty = !!status && !(jobs || projects || (status.documents && !isListingScope(scope)))
  const examples =
    projects && !jobs
      ? [
          { icon: Handshake, text: 'Find freelance projects with email contact' },
          { icon: ChartNoAxesColumn, text: 'Compare projects with listed budgets' },
          { icon: MessageSquare, text: 'Show projects accepting direct messages' },
        ]
      : jobs
        ? [
            { icon: Globe2, text: 'Find remote Python roles open to applicants worldwide' },
            { icon: ChartNoAxesColumn, text: 'Compare pay for remote design roles' },
            status?.freelance
              ? { icon: Handshake, text: 'Find freelance projects with email contact' }
              : { icon: MapPinned, text: 'Which jobs offer visa sponsorship?' },
          ]
        : [
            { icon: BookOpen, text: 'Summarize the main points with citations' },
            { icon: Search, text: 'Find the requirements and deadlines' },
            { icon: MessageSquare, text: 'What questions should I follow up on?' },
          ]
  const ScopeIcon =
    scope === 'freelance'
      ? Handshake
      : scope === 'jobs'
        ? BriefcaseBusiness
        : scope === 'all'
          ? Layers
          : FileText
  const home = (
    <div className="hero">
      <h1>
        Ask Atlas<span>.</span>
      </h1>
      <p>
        {!status
          ? error
            ? 'Your library is unavailable.'
            : 'Connecting to your library…'
          : scope === 'freelance'
            ? empty
              ? 'No projects available. Check the latest sync in your library.'
              : 'Explore ' +
                fmt(status.freelance) +
                ' freelance ' +
                (status.freelance === 1 ? 'project' : 'projects') +
                ' and check how to reach each client.'
            : empty && scope === 'jobs'
              ? 'No jobs in the index yet. Check your library or choose another source.'
              : empty
                ? 'Add a document to start asking questions.'
                : scope === 'jobs'
                  ? 'Search ' + fmt(status.jobs) + ' jobs and see the listings behind each answer.'
                  : typeof scope === 'number'
                    ? 'Find answers in your selected document.'
                    : 'Explore your library and trace answers back to their sources.'}
      </p>
    </div>
  )
  return (
    <div className={'shell ' + (history ? 'show-nav' : '')}>
      {history && (
        <>
          <button className="overlay" aria-label="Close navigation" onClick={showPanel} />
          <aside aria-label="Navigation">
            <div className="brand">
              <img src="/orbilark.svg" alt="" />
              Orbilark <span>Atlas</span>
              <button
                className="icon"
                aria-label="Hide sidebar"
                title="Hide sidebar"
                ref={closeNav}
                onClick={showPanel}
              >
                <PanelLeft />
              </button>
            </div>
            <button className="primary create" onClick={() => move()} disabled={busy}>
              <Plus />
              New chat
            </button>
            <button className="nav-action" onClick={() => open('library')} disabled={!status || busy}>
              <LibraryBig />
              Knowledge library
            </button>
            {dashboard && (
              <a className="nav-action" href={dashboard} target="_blank" rel="noopener noreferrer">
                <BriefcaseBusiness />
                Job dashboard
                <ArrowUpRight />
              </a>
            )}
            <section className="history">
              <h2>Chat history</h2>
              <div className="search">
                <Search />
                <input
                  aria-label="Search chats"
                  type="search"
                  placeholder="Search chats"
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                />
              </div>
              <div className="chat-list">
                {list.map((c) => (
                  <div key={c.id} className={c.id === chat?.id ? 'active' : ''}>
                    <button
                      disabled={busy}
                      aria-current={c.id === chat?.id ? 'page' : undefined}
                      title={c.title}
                      onClick={() => select(c.id)}
                    >
                      {c.pinned ? <Pin /> : <MessageSquare />}
                      <span dir="auto">{c.title}</span>
                    </button>
                    <button
                      className="icon"
                      disabled={busy}
                      aria-label={'Options for ' + c.title}
                      onClick={() => options(c)}
                    >
                      <Ellipsis />
                    </button>
                  </div>
                ))}
                {!list.length && (
                  <p>{query ? 'No chats found.' : 'Your conversations will appear here.'}</p>
                )}
              </div>
            </section>
            {status && (
              <button className="nav-status" onClick={() => open('library')} disabled={busy}>
                <Database />
                <span>
                  <b>
                    {fmt(status.jobs)} jobs · {fmt(status.freelance)} projects · {fmt(status.documents)}{' '}
                    {status.documents === 1 ? 'document' : 'documents'}
                  </b>
                  {status.syncing
                    ? 'Syncing Orbilark listings…'
                    : status.semantic === 'ready'
                      ? 'Hybrid search ready'
                      : status.semantic === 'indexing'
                        ? 'Building semantic index…'
                        : 'Keyword search ready'}
                </span>
              </button>
            )}
          </aside>
        </>
      )}
      <main inert={history && small}>
        <header className="top">
          {!history && (
            <button
              className="icon"
              aria-label="Show sidebar"
              title="Show sidebar"
              ref={navButton}
              onClick={showPanel}
            >
              <PanelLeft />
            </button>
          )}
          {!history && !chat && <img src="/orbilark.svg" alt="" />}
          <strong className="chat-title" dir="auto" title={chat?.title}>
            {chat?.title || (history ? 'New chat' : 'Orbilark Atlas')}
          </strong>
          <button
            className="model"
            aria-label={answerMode}
            title={answerMode}
            disabled={!status}
            onClick={() => open('settings')}
          >
            <span className="dot" />
            <span className="model-label">{answerMode}</span>
            <ChevronDown />
          </button>
          <Appearance />
          {chat && (
            <button
              className="icon"
              aria-label="Chat options"
              disabled={busy}
              onClick={() => options(chat)}
            >
              <Ellipsis />
            </button>
          )}
          {!history && (!welcome || !!draft) && (
            <button
              className="icon"
              aria-label="New chat"
              title="New chat"
              onClick={() => move()}
              disabled={busy}
            >
              <Plus />
            </button>
          )}
        </header>
        {error && (
          <div role="alert">
            {error} <button onClick={refresh}>Retry connection</button>
          </div>
        )}
        <div className={welcome ? 'start' : 'conversation'}>
          {welcome ? (
            home
          ) : (
            <div
              className="feed"
              ref={feed}
              onScroll={(e) => {
                const el = e.currentTarget
                const gap = el.scrollHeight - el.scrollTop - el.clientHeight
                setScrolled(gap > 200)
                follow.current = gap < 100
              }}
            >
              <div className="stream">
                {messages.map((m, i) => (
                  <article key={m.id} className={m.role}>
                    {m.role === 'assistant' ? (
                      <>
                        <div className="by">
                          <img src="/orbilark.svg" alt="" />
                          Atlas{' '}
                          <span>
                            {m.provider}
                            {m.elapsedMs ? ' · ' + (m.elapsedMs / 1000).toFixed(1) + 's' : ''}
                          </span>
                        </div>
                        <Answer message={m} inspect={inspect} />
                      </>
                    ) : (
                      <p dir="auto">{m.text}</p>
                    )}
                    <div className="tools">
                      <button
                        title="Copy"
                        aria-label="Copy"
                        onClick={() =>
                          copy(asText(m))
                            .then(() => notify('Copied'))
                            .catch((e) => notify(problem(e)))
                        }
                      >
                        <Copy />
                      </button>
                      {m.role === 'user' && (
                        <button
                          title="Edit question"
                          aria-label="Edit question"
                          onClick={() => {
                            write(m.text)
                            focus()
                          }}
                        >
                          <Pencil />
                        </button>
                      )}
                      {i === messages.length - 1 &&
                        m.role === 'assistant' &&
                        !busy &&
                        messages[i - 1]?.role === 'user' && (
                          <button disabled={unavailable} onClick={() => ask(messages[i - 1].text, true)}>
                            <RotateCcw />
                            Regenerate
                          </button>
                        )}
                    </div>
                  </article>
                ))}
                {pending && (
                  <div className="pending">
                    <p dir="auto">{pending.message}</p>
                    <div role="status">
                      <LoaderCircle className="spin" />{' '}
                      {local ? 'Finding passages…' : 'Checking sources and preparing an answer…'}
                    </div>
                  </div>
                )}
                {failed && (
                  <div className="pending">
                    <p dir="auto">{failed.ask.message}</p>
                    <div role="alert">{failed.reason}</div>
                    <div className="actions">
                      <button
                        className="minor"
                        disabled={unavailable}
                        onClick={() => ask(failed.ask.message, failed.ask.regenerate)}
                      >
                        <RotateCcw />
                        Retry
                      </button>
                      <button
                        className="minor"
                        onClick={() => {
                          write(failed.ask.message)
                          setFailure(undefined)
                          focus()
                        }}
                      >
                        <Pencil />
                        Edit
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="composer-wrap">
            {!welcome && scrolled && (
              <button
                className="icon jump"
                aria-label="Jump to latest"
                onClick={() => {
                  if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
                }}
              >
                <ArrowDown />
              </button>
            )}
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault()
                ask(draft)
              }}
            >
              <textarea
                rows={2}
                ref={input}
                aria-label="Message Atlas"
                dir="auto"
                placeholder={
                  welcome
                    ? scope === 'freelance'
                      ? 'Ask about projects, budgets or how to reply…'
                      : jobs
                        ? 'Ask about jobs, skills or hiring locations…'
                        : 'Ask a question about your sources…'
                    : 'Ask a follow-up…'
                }
                maxLength={4000}
                value={draft}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    (!matchMedia('(pointer: coarse)').matches || e.metaKey || e.ctrlKey)
                  ) {
                    e.preventDefault()
                    ask(draft)
                  }
                }}
              />
              <div className="controls">
                <button
                  type="button"
                  className="icon"
                  aria-label="Add document"
                  title="Add document"
                  disabled={busy || !status}
                  onClick={() => open('add')}
                >
                  <Paperclip />
                </button>
                <label className="scope">
                  <ScopeIcon />
                  <span>{scopeName || 'Choose sources'}</span>
                  <ChevronDown />
                  <select
                    aria-label="Sources"
                    value={scope}
                    disabled={busy}
                    onChange={(e) => {
                      setScope(scopeValue(e.target.value))
                      if (!isListingScope(scopeValue(e.target.value))) setLocal(true)
                    }}
                  >
                    {unavailable && <option value={scope}>Document removed</option>}
                    <Options documents={documents} />
                  </select>
                </label>
                <button
                  type="button"
                  className="icon"
                  title="Answer settings"
                  aria-label="Answer settings"
                  disabled={!status}
                  onClick={() => open('settings')}
                >
                  <Settings2 />
                </button>
                {draft.length > 3600 && <small>{draft.length}/4000</small>}
                {pending ? (
                  <button
                    className="send"
                    type="button"
                    aria-label="Stop response"
                    onClick={() => request.current?.abort()}
                  >
                    <Square fill="currentColor" />
                  </button>
                ) : (
                  <button
                    className="send"
                    type="submit"
                    aria-label="Send"
                    disabled={busy || !draft.trim() || !status || unavailable}
                  >
                    <ArrowUp />
                  </button>
                )}
              </div>
            </form>
            <div className="hint">
              {unavailable ? (
                'This document was removed. Choose another source.'
              ) : local ? (
                <>
                  <LockKeyhole />
                  Local search only.
                  {status?.provider !== 'Local' && (
                    <button onClick={() => open('settings')}>Enable AI answers</button>
                  )}
                </>
              ) : !isListingScope(scope) && status?.documents ? (
                'Matching text may be sent to ' + status.provider + '. Use settings for local search.'
              ) : (
                'Check important details against the sources.'
              )}
            </div>
          </div>
          {welcome &&
            status &&
            (empty && isListingScope(scope) ? (
              <button className="primary" onClick={() => open('library')}>
                <LibraryBig />
                Knowledge library
              </button>
            ) : empty ? (
              <button className="primary" onClick={() => open('add')}>
                <Plus />
                Add document
              </button>
            ) : (
              <div className="examples">
                <h2>Try a question</h2>
                {examples.map(({ icon: Icon, text }) => (
                  <button key={text} onClick={() => ask(text)} disabled={busy || unavailable}>
                    <Icon />
                    {text}
                    <ArrowUpRight />
                  </button>
                ))}
              </div>
            ))}
        </div>
      </main>
      {status && (modal === 'library' || modal === 'add') && (
        <Library
          status={status}
          documents={documents}
          close={dismiss}
          ask={(s) => move(undefined, s)}
          add={modal === 'add'}
          scope={scope}
          limit={limit}
          refresh={refresh}
        />
      )}
      {modal === 'sources' && source && (
        <Dialog title="Answer sources" wide close={dismiss}>
          <SourceList {...source} notify={notify} />
          {notice && <p role="status">{notice}</p>}
        </Dialog>
      )}
      {modal === 'settings' && status && (
        <Dialog title="Answer settings" close={dismiss}>
          <h3>Answer mode</h3>
          <div className="modes">
            {status.provider !== 'Local' && (
              <button aria-pressed={!local} disabled={busy} onClick={() => setLocal(false)}>
                <span>
                  <b>
                    {status.provider} · {status.model}
                  </b>
                  Send questions, recent context and relevant passages to the configured model.
                </span>
                {!local && <Check />}
              </button>
            )}
            <button aria-pressed={local} disabled={busy} onClick={() => setLocal(true)}>
              <span>
                <b>Local search</b>Show matching passages without calling a model.
              </span>
              {local && <Check />}
            </button>
          </div>
          <label>
            Maximum sources per answer
            <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <p>Chats and uploads are stored on this server. Anyone with workspace access can read them.</p>
          <button className="primary" onClick={dismiss}>
            Done
          </button>
        </Dialog>
      )}
      {target && modal === 'manage' && (
        <Dialog title="Chat options" close={dismiss}>
          <form
            className="rename"
            onSubmit={(e) => {
              e.preventDefault()
              void modify({ title: title.trim() })
            }}
          >
            <input
              aria-label="Chat name"
              maxLength={150}
              value={title}
              onChange={(e) => rename(e.target.value)}
            />
            <button className="primary" disabled={!title.trim() || busy}>
              Rename
            </button>
          </form>
          <button
            className="nav-action"
            disabled={busy}
            onClick={() => modify({ pinned: !target.pinned })}
          >
            {target.pinned ? <PinOff /> : <Pin />}
            {target.pinned ? 'Unpin chat' : 'Pin chat'}
          </button>
          <button
            className="nav-action"
            onClick={async () => {
              try {
                download(await api<Chat>('chats/' + target.id))
                dismiss()
              } catch (e) {
                notify(problem(e))
              }
            }}
          >
            <Download />
            Download conversation
          </button>
          <button className="nav-action delete" disabled={busy} onClick={() => open('delete')}>
            <Trash2 />
            Delete chat
          </button>
          {notice && <p role="alert">{notice}</p>}
        </Dialog>
      )}
      {target && modal === 'delete' && (
        <Dialog title="Delete chat?" close={dismiss}>
          <p>“{target.title}” and its messages will be removed from this workspace.</p>
          <div className="actions">
            <button className="minor" onClick={dismiss}>
              Cancel
            </button>
            <button className="primary danger" disabled={busy} onClick={() => modify()}>
              Delete chat
            </button>
          </div>
          {notice && <p role="alert">{notice}</p>}
        </Dialog>
      )}
      {notice && !modal && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Atlas />)
