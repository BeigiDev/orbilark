import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Banknote,
  BookOpen,
  BriefcaseBusiness,
  Columns2,
  Check,
  ChevronRight,
  Copy,
  Download,
  Ellipsis,
  FileText,
  Globe2,
  History,
  Info,
  MapPin,
  Maximize2,
  MessagesSquare,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search as Lens,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Job, Search, Status } from '../shared/model'
import { api, Dialog, Mark, number } from './common'
import { Detail, type Change } from './Panels'
import { ReplyText } from './ReplyText'
import {
  titleOf,
  sortThreads,
  transcript,
  messageText,
  asJobRef,
  type Thread,
  type ChatLine,
} from './conversations'
import { useConversations, type Entry } from './useConversations'
import type { Reading } from './BriefLanguage'
import './chat.css'

type Props = {
  entry: Entry
  visible: boolean
  filters: Search
  assistant?: Status['assistant']
  close: () => void
  apply: (value: Search) => void
  patch: (id: number, change: Change) => Promise<boolean>
  reading: (id: number) => Reading
}
type Action = { target: Thread; kind: 'options' | 'rename' | 'delete' }
type Suggestion = [LucideIcon, string, string]
const atlasUrl = import.meta.env.VITE_ATLAS_URL?.trim()
const explore = (useResponses: boolean): Suggestion[] => [
  [Globe2, 'Work from anywhere', 'Find worldwide engineering roles'],
  useResponses
    ? [Banknote, 'Compare pay', 'Compare pay for remote design jobs']
    : [Banknote, 'Explore salaries', 'Which remote jobs list pay?'],
  useResponses
    ? [BriefcaseBusiness, 'Check requirements', 'Find Python roles and explain the requirements']
    : [BriefcaseBusiness, 'Find openings', 'Show design jobs from this week'],
  [MessagesSquare, 'Interview prep', 'Help me prepare for an interview'],
]
const projects: Suggestion[] = [
  [BriefcaseBusiness, 'Project briefs', 'Find freelance projects'],
  [Banknote, 'Published rates', 'Show freelance projects with a budget'],
  [MessagesSquare, 'Reach out privately', 'Find freelance projects with email contact'],
  [Globe2, 'Location', 'Show remote freelance projects'],
]
const pitch: Suggestion[] = [
  [FileText, 'Scope', 'Summarize this project'],
  [MessagesSquare, 'Contact', 'How do I contact the poster?'],
  [Sparkles, 'Draft a pitch', 'Draft a short proposal with placeholders for my experience and rate'],
  [Banknote, 'Negotiate', 'What should I clarify about payment and deliverables?'],
]
const review: Suggestion[] = [
  [FileText, 'Role overview', 'Summarize this role'],
  [Sparkles, 'Tailor my résumé', 'What skills should I highlight?'],
  [Globe2, 'Check eligibility', 'Can I work from anywhere?'],
  [MessagesSquare, 'Interview prep', 'Help me prepare for an interview'],
]
function Tool({
  label,
  run,
  children,
  pressed,
}: {
  label: string
  run: () => void
  children: ReactNode
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      className="chat-tool"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={run}
    >
      {children}
    </button>
  )
}
function localTime(at: number) {
  return new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
function saveTranscript(t: Thread) {
  const blob = new Blob([transcript(t)], { type: 'text/plain;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'Orbilark-' + new Date(t.updated).toISOString().slice(0, 10) + '.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    // The Tailscale HTTP origin can lack the secure-context Clipboard API.
    const temp = document.createElement('textarea')
    temp.value = value
    temp.setAttribute('readonly', '')
    temp.className = 'chat-clipboard'
    const active = document.activeElement
    document.querySelector('dialog.rove-chat[open]')?.append(temp)
    try {
      temp.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      temp.remove()
      if (active instanceof HTMLElement) active.focus({ preventScroll: true })
    }
  }
}

function Welcome({
  freelance,
  job,
  send,
  useResponses,
}: {
  freelance: boolean
  job?: Thread['job']
  send: (prompt: string) => void
  useResponses: boolean
}) {
  const prompts = freelance ? (job ? pitch : projects) : job ? review : explore(useResponses)
  return (
    <div className="chat-welcome">
      <div className="chat-sky">
        <h2>
          {freelance
            ? job
              ? 'Plan a pitch'
              : 'Find your next client'
            : job
              ? 'Is this a fit?'
              : 'Where to next?'}
        </h2>
        <p>
          {freelance
            ? 'Check the brief, compare rates and plan a reply.'
            : job
              ? 'Check the requirements and plan your application.'
              : useResponses
                ? 'Find jobs, compare roles and check where you can work.'
                : 'Find jobs, tailor your résumé and practice for interviews.'}
        </p>
      </div>
      <h3>Suggested prompts</h3>
      <div className="chat-prompts">
        {prompts.map(([Icon, name, prompt]) => (
          <button key={name} onClick={() => send(prompt)}>
            <span className="prompt-icon">
              <Icon size={19} />
            </span>
            <span className="prompt-copy">
              <b>{name}</b>
              {prompt}
            </span>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </div>
    </div>
  )
}

function listingLocation(job: NonNullable<ChatLine['jobs']>[number]) {
  if (job.reviewLocation) return 'Worldwide · Check restrictions'
  const place = job.worldwide ? 'Worldwide' : job.location
  const mode = job.workplace !== 'Unspecified' && job.workplace !== place && job.workplace
  return [mode, place].filter(Boolean).join(' · ')
}

function MatchCards({
  line,
  open,
  apply,
  compare,
}: {
  line: ChatLine
  open: (id: number) => void
  apply: Props['apply']
  compare?: () => void
}) {
  const jobs = line.jobs || []
  return (
    <>
      {!!jobs.length && (
        <details className="chat-sources" open>
          <summary>
            <ChevronRight size={15} />
            {line.search?.vertical === 'freelance'
              ? 'Project briefs'
              : jobs.length === 1
                ? 'Job listing'
                : 'Job listings'}
            {line.total !== undefined && (
              <span>
                {jobs.length < line.total && jobs.length + ' of '}
                {number(line.total)} {line.total === 1 ? 'match' : 'matches'}
              </span>
            )}
          </summary>
          <div className="chat-cards">
            {jobs.map((j, i) => {
              const location = listingLocation(j)
              return (
                <button key={j.id} className="chat-result" onClick={() => open(j.id)}>
                  <span className="job-ref">{i + 1}</span>
                  <span>
                    <b>
                      {j.active === false && <span className="chat-closed">Closed</span>}
                      {j.title}
                    </b>
                    <small>
                      {j.company}
                      {j.sourceName && j.sourceName !== j.company && ' · ' + j.sourceName}
                    </small>
                    {location && (
                      <small className={j.reviewLocation ? 'chat-restrictions' : ''}>
                        <MapPin size={12} />
                        {location}
                      </small>
                    )}
                  </span>
                  <ChevronRight size={17} />
                </button>
              )
            })}
          </div>
        </details>
      )}
      {line.search && (
        <div className="chat-match-actions">
          <button className="chat-view" onClick={() => apply(line.search!)}>
            {line.total !== undefined && !jobs.length
              ? 'View results (' + number(line.total) + ')'
              : 'View results'}
            <ArrowUpRight size={15} />
          </button>
          {compare && jobs.length > 1 && (
            <button className="chat-view" onClick={compare}>
              <Columns2 size={15} />
              Compare roles
            </button>
          )}
        </div>
      )}
    </>
  )
}

function ChatHistory({
  chats,
  active,
  select,
  start,
  manage,
  back,
}: {
  chats: Thread[]
  active: string
  select: (id: string) => void
  start: () => void
  manage: (t: Thread) => void
  back: () => void
}) {
  const [query, filter] = useState('')
  const entries = sortThreads(chats, query)
  const today = new Date().setHours(0, 0, 0, 0)
  const group = (t: Thread) => (t.pinned ? 'Pinned' : t.updated >= today ? 'Today' : 'Earlier')
  return (
    <section aria-label="Chat history" className="chat-library">
      <div className="library-head">
        <h3>Chat history</h3>
        <Tool label="Hide history" run={back}>
          <PanelLeftClose size={18} />
        </Tool>
      </div>
      <button className="primary" onClick={start}>
        <Plus size={17} />
        New chat
      </button>
      <label className="chat-find">
        <Lens size={16} />
        <input
          type="search"
          value={query}
          aria-label="Search chats"
          placeholder="Search chats"
          onChange={(e) => filter(e.target.value)}
        />
      </label>
      <div className="library-scroll">
        {!entries.length && (
          <div className="library-empty">
            <MessagesSquare size={25} />
            <b>{query ? 'No matching chats' : 'No conversations yet'}</b>
            <p>{query ? 'Try another word.' : 'Send a message to start your history.'}</p>
          </div>
        )}
        {entries.map((item, i) => (
          <div key={item.id}>
            {(!i || group(item) !== group(entries[i - 1])) && <h4>{group(item)}</h4>}
            <div className={'library-row' + (item.id === active ? ' active' : '')}>
              <button
                onClick={() => select(item.id)}
                aria-current={item.id === active ? true : undefined}
                title={titleOf(item)}
              >
                {item.pinned ? (
                  <Pin size={15} />
                ) : item.job ? (
                  <BriefcaseBusiness size={15} />
                ) : (
                  <MessagesSquare size={15} />
                )}
                <span>
                  <span dir="auto">{titleOf(item)}</span>
                  <small>
                    {item.draft.trim() ? 'Draft · ' : ''}
                    {item.updated >= today
                      ? localTime(item.updated)
                      : new Date(item.updated).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                  </small>
                </span>
              </button>
              <Tool label={'Options for ' + titleOf(item)} run={() => manage(item)}>
                <Ellipsis size={17} />
              </Tool>
            </div>
          </div>
        ))}
      </div>
      {atlasUrl && /^https?:\/\//i.test(atlasUrl) && (
        <a className="library-atlas" href={atlasUrl} target="_blank" rel="noopener noreferrer">
          <BookOpen size={17} /> Open Atlas <ArrowUpRight size={15} />
        </a>
      )}
      <div className="library-bottom">
        <Info size={14} />
        History stays in this browser
      </div>
    </section>
  )
}

export default function Chat({
  visible,
  entry,
  filters,
  assistant,
  apply,
  close,
  patch,
  reading,
}: Props) {
  const useResponses = assistant?.provider === 'Responses API'
  const { thread, chats, problem, start, select, send, stop, remove, draft, change, busy } =
    useConversations(entry, filters, useResponses)
  const [expanded, expand] = useState(false)
  const [history, showHistory] = useState(false)
  const [action, manage] = useState<Action>()
  const [preview, setPreview] = useState<Job>()
  const [notice, notify] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const [more, setMore] = useState(false)
  const [rename, writeName] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const feed = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const { messages, job } = thread
  const last = messages.at(-1)
  const target = action && chats.find((x) => x.id === action.target.id)
  const wide = () => expanded && window.matchMedia('(min-width: 880px)').matches

  function focus() {
    requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }))
  }
  function hideHistory() {
    showHistory(false)
    if (window.matchMedia('(pointer:fine)').matches) focus()
  }
  function newChat() {
    start()
    showHistory(wide() && history)
    manage(undefined)
    setMore(false)
    focus()
  }
  function toggleSize() {
    showHistory(!expanded && window.matchMedia('(min-width: 880px)').matches)
    expand(!expanded)
  }
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 880px)')
    const collapse = () => {
      if (!desktop.matches) showHistory(false)
    }
    desktop.addEventListener('change', collapse)
    return () => desktop.removeEventListener('change', collapse)
  }, [])
  function dismiss() {
    showHistory(false)
    close()
  }
  function bottom() {
    const node = feed.current
    if (node) {
      node.scrollTop = node.scrollHeight
      follow.current = true
      setScrolled(false)
    }
  }
  const open = useCallback(async (id: number) => {
    try {
      setPreview(await api<Job>('jobs/' + id))
    } catch {
      notify('This job is no longer available.')
    }
  }, [])
  function copy(line: ChatLine) {
    copyText(messageText(line)).then((ok) => notify(ok ? 'Copied' : 'Select the text to copy it.'))
  }
  function submit(value: string, retry = false) {
    follow.current = true
    void send(value, retry)
    if (window.matchMedia('(pointer:coarse)').matches) composer.current?.blur()
    else focus()
  }
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 2300)
    return () => clearTimeout(id)
  }, [notice])
  useLayoutEffect(() => {
    if (!visible) return
    const node = dialog.current!
    node.showModal()
    if (window.matchMedia('(pointer:fine)').matches) focus()
    return () => node.close()
  }, [visible])
  useLayoutEffect(() => {
    const input = composer.current
    if (!input || !visible) return
    const size = () => {
      input.style.height = 'auto'
      input.style.height = input.scrollHeight + 'px'
    }
    size()
    window.addEventListener('resize', size)
    return () => window.removeEventListener('resize', size)
  }, [visible, thread.draft, thread.id, expanded, history])
  useLayoutEffect(() => {
    if (visible) {
      follow.current = true
      if (messages.length) bottom()
      else if (feed.current) {
        feed.current.scrollTop = 0
        setScrolled(false)
      }
    }
  }, [thread.id, visible])
  useLayoutEffect(() => {
    if (!visible || !follow.current || !last) return
    const node = feed.current
    if (!node) return
    if (last?.role === 'assistant') {
      const reply = node.querySelector<HTMLElement>('.chat-line:last-child')
      if (reply) node.scrollTop = Math.min(node.scrollHeight - node.clientHeight, reply.offsetTop - 18)
    } else bottom()
  }, [visible, last, busy])
  if (!visible) return null
  return (
    <>
      <dialog
        ref={dialog}
        aria-label="Ask Orbilark"
        className={'rove-chat' + (expanded ? ' expanded' : '') + (history ? ' with-history' : '')}
        onClick={(e) => {
          if (e.target === e.currentTarget) dismiss()
        }}
        onCancel={(e) => {
          e.preventDefault()
          if (history && !wide()) hideHistory()
          else if (expanded) toggleSize()
          else dismiss()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
            e.preventDefault()
            newChat()
          }
        }}
      >
        {history && (
          <ChatHistory
            chats={chats}
            active={thread.id}
            start={newChat}
            manage={(target) => manage({ kind: 'options', target })}
            select={(id) => {
              select(id)
              if (!wide()) showHistory(false)
              focus()
            }}
            back={hideHistory}
          />
        )}
        <div className="chat-pane">
          <div className="chat-top">
            {expanded && !history && (
              <Tool label="Chat history" run={() => showHistory(true)}>
                <PanelLeftOpen size={19} />
              </Tool>
            )}
            <img src="/orbilark.svg" alt="" width="35" />
            <div className="chat-brand">
              <h2>Ask Orbilark</h2>
              <span>{assistant ? assistant.provider + ' · ' + assistant.model : 'Local assistant'}</span>
            </div>
            <div className="chat-controls">
              {!(history && expanded) && (
                <button
                  className="chat-new"
                  onClick={newChat}
                  title="New chat (Ctrl/⌘ + Shift + O)"
                  aria-label="New chat"
                >
                  <Plus size={17} />
                  <span>New chat</span>
                </button>
              )}
              {!expanded && (
                <Tool label="Chat history" run={() => showHistory(true)}>
                  <History size={19} />
                </Tool>
              )}
              {!!messages.length && (
                <Tool label="Chat options" run={() => manage({ kind: 'options', target: thread })}>
                  <Ellipsis size={19} />
                </Tool>
              )}
              <Tool label={expanded ? 'Exit fullscreen' : 'Fullscreen'} run={toggleSize}>
                {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </Tool>
              <Tool label="Close" run={dismiss}>
                <X size={21} />
              </Tool>
            </div>
          </div>
          {job && (
            <div className="chat-attachment">
              <button onClick={() => open(job.id)} title="View job details">
                <Mark name={job.company} />
                <span>
                  <b>{job.title}</b>
                  <small>{job.company}</small>
                </span>
                <ChevronRight size={16} />
              </button>
              <Tool run={newChat} label="Start a chat without this job">
                <X size={16} />
              </Tool>
            </div>
          )}
          <div
            className="chat-feed"
            ref={feed}
            onScroll={(e) => {
              const el = e.currentTarget
              const gap = el.scrollHeight - el.scrollTop - el.clientHeight
              follow.current = gap < 70
              setScrolled(gap > 150)
            }}
          >
            {!messages.length ? (
              <Welcome
                freelance={filters.vertical === 'freelance'}
                job={job}
                send={submit}
                useResponses={useResponses}
              />
            ) : (
              <div className="chat-stream" aria-live="polite">
                {messages.map((line, i) => (
                  <div key={line.at + '-' + i} className={'chat-line chat-' + line.role}>
                    {line.role === 'assistant' && (
                      <div className="chat-sender">
                        <img src="/orbilark.svg" alt="" />
                        Orbilark
                        {line.provider === 'Local' && <span>Local reply</span>}
                        {line.provider === 'Responses API' && (line.search || !!line.jobs?.length) && (
                          <span className="index-label">Job index</span>
                        )}
                        <time>{localTime(line.at)}</time>
                      </div>
                    )}
                    {line.role === 'user' ? (
                      <p className="chat-question" dir="auto">
                        {line.text}
                      </p>
                    ) : line.role === 'assistant' ? (
                      <div className="chat-answer">
                        <ReplyText text={line.text} jobs={line.jobs} open={open} />
                        <MatchCards
                          line={line}
                          open={open}
                          apply={apply}
                          compare={
                            useResponses && last === line && !busy
                              ? () =>
                                  submit(
                                    'Compare these roles by requirements, location restrictions and pay.',
                                  )
                              : undefined
                          }
                        />
                      </div>
                    ) : (
                      <p className="chat-interrupt">{line.text}</p>
                    )}
                    <div className="chat-line-actions">
                      {line.role === 'user' && <time>{localTime(line.at)}</time>}
                      {(line.role === 'user' || line.role === 'assistant') && (
                        <Tool
                          label={line.role === 'user' ? 'Copy question' : 'Copy reply'}
                          run={() => copy(line)}
                        >
                          <Copy size={15} />
                        </Tool>
                      )}
                      {line.role === 'user' && (
                        <Tool
                          label="Reuse question"
                          run={() => {
                            draft(line.text)
                            focus()
                          }}
                        >
                          <Pencil size={15} />
                        </Tool>
                      )}
                      {i === messages.length - 1 &&
                        !busy &&
                        line.role !== 'user' &&
                        messages[i - 1]?.role === 'user' && (
                          <button
                            className="chat-retry"
                            onClick={() => submit(messages[i - 1].text, true)}
                          >
                            <RotateCcw size={14} />
                            {line.role === 'assistant' ? 'Regenerate' : 'Retry'}
                          </button>
                        )}
                    </div>
                  </div>
                ))}
                {busy && (
                  <div role="status" className="chat-thinking">
                    <img src="/orbilark.svg" alt="" />
                    Thinking
                    <span />
                    <span />
                    <span />
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="chat-bottom">
            {scrolled && !!messages.length && (
              <button
                className="chat-jump"
                aria-label="Jump to latest"
                title="Jump to latest"
                onClick={bottom}
              >
                <ArrowDown size={17} />
              </button>
            )}
            {(notice || problem) && (
              <span role="status" className="chat-toast">
                {notice || problem}
              </span>
            )}
            <form
              className="compose"
              onSubmit={(e) => {
                e.preventDefault()
                if (!busy) submit(thread.draft)
              }}
            >
              <textarea
                ref={composer}
                value={thread.draft}
                dir="auto"
                onChange={(e) => draft(e.target.value)}
                rows={1}
                maxLength={1200}
                aria-label="Message Orbilark"
                placeholder={
                  job
                    ? 'Ask about this role…'
                    : messages.length
                      ? 'Ask a follow-up…'
                      : 'Ask about jobs, skills or locations…'
                }
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    (!window.matchMedia('(pointer:coarse)').matches || e.ctrlKey || e.metaKey)
                  ) {
                    e.preventDefault()
                    if (!busy) submit(thread.draft)
                  }
                }}
              />
              <div className="compose-tools">
                <button
                  type="button"
                  className="chat-info"
                  aria-expanded={more}
                  onClick={() => setMore(!more)}
                >
                  <ShieldCheck size={15} />
                  Chat privacy
                </button>
                {thread.draft.length >= 1000 ? (
                  <span>{thread.draft.length}/1200</span>
                ) : (
                  <small>Shift + Enter for a new line</small>
                )}
                {busy ? (
                  <button
                    type="button"
                    className="chat-send"
                    aria-label="Stop response"
                    title="Stop response"
                    onClick={stop}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    className="chat-send"
                    aria-label="Send"
                    title="Send"
                    disabled={!thread.draft.trim()}
                  >
                    <ArrowUp size={21} />
                  </button>
                )}
              </div>
            </form>
            {more && (
              <p className="chat-note">
                History and drafts stay in this browser.{' '}
                {useResponses
                  ? 'The Responses API can receive your question, recent messages, search criteria, match counts and public excerpts from selected or matching listings.'
                  : assistant
                    ? 'Ollama may receive your question and public details from a selected job.'
                    : 'Your questions are processed on this server.'}{' '}
                Your private tracker notes are excluded.
              </p>
            )}
          </div>
        </div>
      </dialog>
      {action && target && (
        <Dialog
          title={
            action.kind === 'delete'
              ? 'Delete chat?'
              : action.kind === 'rename'
                ? 'Rename chat'
                : 'Chat options'
          }
          kind="popup"
          close={() => manage(undefined)}
        >
          <div className="chat-manage">
            {action.kind === 'options' ? (
              <>
                <p dir="auto">{titleOf(target)}</p>
                <button
                  onClick={() => {
                    writeName(titleOf(target))
                    manage({ target, kind: 'rename' })
                  }}
                >
                  <Pencil />
                  Rename
                </button>
                <button
                  onClick={() => {
                    change(target.id, (t) => ({ ...t, pinned: !t.pinned }))
                    manage(undefined)
                  }}
                >
                  {target.pinned ? <PinOff /> : <Pin />}
                  {target.pinned ? 'Unpin chat' : 'Pin chat'}
                </button>
                {!!target.messages.length && (
                  <button
                    onClick={() => {
                      saveTranscript(target)
                      manage(undefined)
                    }}
                  >
                    <Download />
                    Download conversation
                  </button>
                )}
                {target.job && (
                  <button
                    onClick={() => {
                      start(target.job)
                      showHistory(false)
                      manage(undefined)
                      focus()
                    }}
                  >
                    <BriefcaseBusiness />
                    New chat about this role
                  </button>
                )}
                <button className="danger" onClick={() => manage({ target, kind: 'delete' })}>
                  <Trash2 />
                  Delete chat
                </button>
              </>
            ) : action.kind === 'rename' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (rename.trim()) {
                    change(target.id, (t) => ({ ...t, name: rename.trim() }))
                    manage(undefined)
                  }
                }}
              >
                <input
                  autoFocus
                  aria-label="Chat name"
                  maxLength={90}
                  className="field"
                  value={rename}
                  onChange={(e) => writeName(e.target.value)}
                />
                <div>
                  <button type="button" className="secondary" onClick={() => manage(undefined)}>
                    Cancel
                  </button>
                  <button className="primary" disabled={!rename.trim()}>
                    <Check size={16} />
                    Save
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>Remove “{titleOf(target)}” and its draft from this browser? This cannot be undone.</p>
                <div>
                  <button className="secondary" onClick={() => manage(undefined)}>
                    Cancel
                  </button>
                  <button
                    className="primary danger"
                    onClick={() => {
                      remove(target)
                      manage(undefined)
                    }}
                  >
                    Delete chat
                  </button>
                </div>
              </>
            )}
          </div>
        </Dialog>
      )}
      {preview && (
        <Detail
          job={preview}
          reading={reading(preview.id)}
          close={() => setPreview(undefined)}
          patch={async (fields) => {
            const ok = await patch(preview.id, fields)
            if (ok) setPreview((prev) => (prev ? { ...prev, ...fields } : prev))
            return ok
          }}
          ask={() => {
            if (job?.id !== preview.id) {
              const existing = chats.find((t) => t.job?.id === preview.id)
              if (existing) select(existing.id)
              else start(asJobRef(preview))
            }
            setPreview(undefined)
            focus()
          }}
        />
      )}
    </>
  )
}
