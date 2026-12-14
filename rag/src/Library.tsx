import { useState } from 'react'
import {
  ArrowLeft,
  BriefcaseBusiness,
  Handshake,
  Check,
  ChevronRight,
  FileText,
  FileUp,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import type { Citation, DocumentInfo, Scope, Status } from '../shared/model'
import { api, date, Dialog, fmt, problem } from './common'
import { SourceList } from './Evidence'

export const scopeValue = (value: string): Scope =>
  value === 'freelance' || value === 'jobs' || value === 'all' || value === 'documents'
    ? value
    : Number(value)
export function Options({ documents }: { documents: DocumentInfo[] }) {
  return (
    <>
      <option value="all">All sources</option>
      <option value="jobs">Orbilark jobs</option>
      <option value="freelance">Freelance projects</option>
      <option value="documents">All documents</option>
      {!!documents.length && (
        <optgroup label="Choose a document">
          {documents.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </optgroup>
      )}
    </>
  )
}

export function Library({
  status,
  documents,
  add,
  scope,
  limit,
  close,
  refresh,
  ask,
}: {
  status: Status
  documents: DocumentInfo[]
  add: boolean
  scope: Scope
  limit: number
  close: () => void
  refresh: () => Promise<void>
  ask: (s: Scope) => void
}) {
  const [page, show] = useState<'browse' | 'add' | 'find'>(add ? 'add' : 'browse')
  const [method, choose] = useState<'file' | 'text'>('file')
  const [title, name] = useState('')
  const [text, write] = useState('')
  const [file, pick] = useState<File>()
  const [term, filter] = useState('')
  const [search, query] = useState('')
  const [target, select] = useState(scope)
  const [results, setResults] = useState<Citation[]>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [notice, notify] = useState('')
  const [removing, remove] = useState<DocumentInfo>()
  const [view, read] = useState<DocumentInfo & { text: string }>()
  async function run(task: () => Promise<void>) {
    if (busy) return
    wait(true)
    warn('')
    notify('')
    try {
      await task()
    } catch (e) {
      warn(problem(e))
    } finally {
      wait(false)
    }
  }
  function browse() {
    read(undefined)
    show('browse')
    warn('')
    notify('')
    remove(undefined)
  }
  function upload() {
    run(async () => {
      if (method === 'file') {
        if (!file) throw Error('Choose a file first.')
        if (file.size > 8 * 1024 * 1024) throw Error('Choose a file smaller than 8 MB.')
        await api('upload?name=' + encodeURIComponent(file.name), file)
      } else {
        await api('documents', { title: title.trim(), text: text.trim() })
      }
      await refresh()
      name('')
      write('')
      pick(undefined)
      filter('')
      browse()
      notify('Document added. Select it below to start a chat.')
    })
  }
  const filtered = documents.filter((d) => d.title.toLowerCase().includes(term.trim().toLowerCase()))
  return (
    <Dialog
      wide
      title="Knowledge library"
      close={() => {
        if (!busy) close()
      }}
    >
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {(view || page !== 'browse' || removing) && (
        <button disabled={busy} className="back" onClick={browse}>
          <ArrowLeft />
          Library
        </button>
      )}
      {busy && (
        <div className="progress" role="status">
          <LoaderCircle className="spin" />
          Working…
        </div>
      )}
      {removing ? (
        <>
          <h3>Delete {removing.title}?</h3>
          <p>This will remove the indexed document. Check existing chats for copies of its excerpts.</p>
          <div className="actions">
            <button disabled={busy} className="minor" onClick={browse}>
              Cancel
            </button>
            <button
              className="primary danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('documents/' + removing.id, undefined, 'DELETE')
                  if (target === removing.id) select('documents')
                  setResults(undefined)
                  await refresh()
                  browse()
                  notify('Document removed.')
                })
              }
            >
              Delete document
            </button>
          </div>
        </>
      ) : view ? (
        <>
          <h3>{view.title}</h3>
          <button className="primary" onClick={() => ask(view.id)}>
            Ask about this document
            <ChevronRight />
          </button>
          <div className="raw" dir="auto">
            {view.text}
          </div>
        </>
      ) : page === 'add' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            upload()
          }}
        >
          <h3>Add a document</h3>
          <p>
            Documents are stored in this shared workspace. AI answers can send matching passages to the
            configured model. Choose local search to keep questions on the server.
          </p>
          <div className="tabs">
            <button type="button" aria-pressed={method === 'file'} onClick={() => choose('file')}>
              Upload a file
            </button>
            <button type="button" aria-pressed={method === 'text'} onClick={() => choose('text')}>
              Paste text
            </button>
          </div>
          {method === 'file' ? (
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                pick(e.dataTransfer.files[0])
              }}
            >
              <FileUp />
              <strong>{file?.name || 'Choose a file or drop it here'}</strong>
              <span>PDF, DOCX, TXT, MD, JSON or CSV up to 8 MB</span>
              <input
                aria-label="Upload a file"
                type="file"
                accept=".pdf,.docx,.txt,.md,.json,.csv"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </label>
          ) : (
            <>
              <label>
                Document title
                <input required maxLength={150} value={title} onChange={(e) => name(e.target.value)} />
              </label>
              <label>
                Document text
                <textarea
                  dir="auto"
                  required
                  maxLength={500000}
                  rows={8}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
            </>
          )}
          <button
            className="primary"
            disabled={busy || (method === 'file' ? !file : !title.trim() || !text.trim())}
          >
            <Plus />
            Add to library
          </button>
        </form>
      ) : page === 'find' ? (
        <>
          <h3>Search passages</h3>
          <p>Inspect matching text without asking the model or adding to chat history.</p>
          <form
            className="find"
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                setResults(
                  (
                    await api<{ sources: Citation[] }>('search', {
                      message: search.trim(),
                      scope: target,
                      limit,
                    })
                  ).sources,
                )
              })
            }}
          >
            <select
              aria-label="Search scope"
              value={target}
              onChange={(e) => {
                select(scopeValue(e.target.value))
                setResults(undefined)
              }}
            >
              <Options documents={documents} />
            </select>
            <input
              autoFocus
              aria-label="Search passages"
              value={search}
              maxLength={4000}
              placeholder="Search for a topic"
              onChange={(e) => {
                query(e.target.value)
                setResults(undefined)
              }}
            />
            <button className="primary" disabled={busy || !search.trim()}>
              <Search />
              Search
            </button>
          </form>
          {results &&
            (results.length ? (
              <SourceList sources={results} notify={notify} />
            ) : (
              <p>No passages found. Try fewer words or change sources.</p>
            ))}
        </>
      ) : (
        <>
          <div className="actions">
            <button className="primary" onClick={() => show('add')}>
              <Plus />
              Add document
            </button>
            <button className="minor" onClick={() => show('find')}>
              <Search />
              Search passages
            </button>
          </div>
          <div className="index-info">
            <h3>{fmt(status.chunks)} passages</h3>
            <p>
              {status.semantic === 'offline'
                ? 'Keyword search is active. Semantic search is offline.'
                : (status.semantic === 'ready'
                    ? 'Semantic search is ready'
                    : 'Indexing for semantic search') +
                  ' · ' +
                  fmt(status.vectors) +
                  ' of ' +
                  fmt(status.vectorTarget) +
                  ' vectors · ' +
                  status.encoder}
            </p>
            {status.semantic === 'indexing' && (
              <progress value={status.vectors} max={Math.max(1, status.vectorTarget)} />
            )}
          </div>
          {(status.syncEnabled || status.jobs > 0) && (
            <div className="library-row">
              <BriefcaseBusiness />
              <button onClick={() => ask('jobs')}>
                <b>{fmt(status.jobs)} Orbilark jobs</b>
                <small>{status.syncedAt ? 'Synced ' + date(status.syncedAt) : 'Job index'}</small>
              </button>
              {status.syncEnabled && (
                <button
                  className="minor"
                  disabled={busy || status.syncing}
                  onClick={() =>
                    run(async () => {
                      await api('sync', {})
                      await refresh()
                      notify('Sync requested.')
                    })
                  }
                >
                  <RefreshCw className={status.syncing ? 'spin' : ''} />
                  {status.syncing ? 'Syncing' : 'Sync listings'}
                </button>
              )}
            </div>
          )}
          {(status.syncEnabled || status.freelance > 0) && (
            <div className="library-row">
              <Handshake />
              <button onClick={() => ask('freelance')}>
                <b>
                  {fmt(status.freelance)} freelance {status.freelance === 1 ? 'project' : 'projects'}
                </b>
                <small>Budgets and client contact channels</small>
              </button>
              <ChevronRight />
            </div>
          )}
          {status.syncError && <p role="alert">{status.syncError}</p>}
          <h3>Documents ({fmt(documents.length)})</h3>
          {documents.length > 0 && (
            <input
              type="search"
              aria-label="Filter documents"
              placeholder="Filter by title"
              value={term}
              onChange={(e) => filter(e.target.value)}
            />
          )}
          {filtered.map((doc) => (
            <div key={doc.id} className="library-row">
              <FileText />
              <button
                disabled={busy}
                title="Read document"
                onClick={() => run(async () => read(await api('documents/' + doc.id)))}
              >
                <b>{doc.title}</b>
                <small>
                  {fmt(doc.chunks)} {doc.chunks === 1 ? 'passage' : 'passages'} · {date(doc.updated)}
                </small>
              </button>
              <button className="minor" onClick={() => ask(doc.id)}>
                Ask
              </button>
              <button className="icon" aria-label={'Delete ' + doc.title} onClick={() => remove(doc)}>
                <Trash2 />
              </button>
            </div>
          ))}
          {!filtered.length && (
            <p>
              {documents.length
                ? 'No matching documents.'
                : 'Add a file or paste text to ask questions about your own material.'}
            </p>
          )}
        </>
      )}
    </Dialog>
  )
}
