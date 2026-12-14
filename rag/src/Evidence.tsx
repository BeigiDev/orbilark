import { memo, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUpRight, BookOpen, BriefcaseBusiness, ChevronRight, Copy, FileText } from 'lucide-react'
import { contactLabels } from '../shared/model'
import type { Citation, DocumentInfo, Message } from '../shared/model'
import { api, copy, external, problem } from './common'
import { citationButtons } from './citations'

export type Inspect = (sources: Citation[], index: number) => void

export const Answer = memo(function Answer({
  message,
  inspect,
}: {
  message: Message
  inspect: Inspect
}) {
  const sources = message.sources || []
  return (
    <>
      <div className="markdown" dir="auto">
        <Markdown
          skipHtml
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[citationButtons(sources.length)]}
          components={{
            img: ({ alt }) => <>{alt}</>,
            a: ({ children }) => <>{children}</>,
            table: ({ children, className }) => (
              <div tabIndex={0} role="region" aria-label="Comparison" className="table">
                <table className={className}>{children}</table>
              </div>
            ),
            button: ({ value }) => {
              const index = Number(value) - 1
              if (!sources[index]) return null
              return (
                <button
                  className="number"
                  title={sources[index].title}
                  aria-label={'Source ' + value + ', ' + sources[index].title}
                  onClick={() => inspect(sources, index)}
                >
                  {value}
                </button>
              )
            },
          }}
        >
          {message.text}
        </Markdown>
      </div>
      {!!sources.length && (
        <button className="inspect-link" onClick={() => inspect(sources, 0)}>
          <BookOpen />
          {sources.length} {sources.length === 1 ? 'source' : 'sources'}
          <span>{sources[0].title}</span>
          <ChevronRight />
        </button>
      )}
    </>
  )
})

export function SourceList({
  sources,
  initial = 0,
  notify,
}: {
  sources: Citation[]
  initial?: number
  notify: (msg: string) => void
}) {
  const [selected, select] = useState(initial)
  const [full, setFull] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const source = sources[selected]
  const url = external(source.url)
  function choose(index: number) {
    select(index)
    setFull('')
    setError('')
  }
  useEffect(() => {
    // The parent dialog first becomes visible in its own effect.
    const frame = requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: 'nearest' })
      top.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [selected])
  async function read() {
    setLoading(true)
    try {
      const data = await api<DocumentInfo & { text: string }>('documents/' + source.id)
      setFull(data.text)
    } catch (e) {
      setError(problem(e))
    } finally {
      setLoading(false)
    }
  }
  return (
    <div ref={top} className="inspection">
      <select
        aria-label="View source"
        value={selected}
        disabled={loading}
        onChange={(e) => choose(Number(e.target.value))}
      >
        {sources.map((item, i) => (
          <option key={i} value={i}>
            {i + 1} · {item.title}
          </option>
        ))}
      </select>
      <div className="source-list">
        {sources.map((item, i) => (
          <button
            key={i}
            disabled={loading}
            aria-pressed={i === selected}
            title={item.title}
            onClick={() => choose(i)}
          >
            <span className="number">{i + 1}</span>
            <span dir="auto">{item.title}</span>
          </button>
        ))}
      </div>
      <div className="source-detail">
        <div className="subtle">
          {source.kind === 'job' ? <BriefcaseBusiness /> : <FileText />}
          {source.source || 'Document'} · Passage {source.section} ·{' '}
          {source.method === 'reference' ? 'Follow-up' : source.method + ' match'}
        </div>
        <h3 dir="auto">{source.title}</h3>
        {source.contact && (
          <p className="contact-route">
            <b>{contactLabels[source.contact]}</b> · Follow the instructions in the original brief.
          </p>
        )}
        <blockquote dir="auto">{source.passage}</blockquote>
        <div className="actions">
          {url && (
            <a target="_blank" rel="noopener noreferrer" href={url}>
              {source.vertical === 'freelance' ? 'Open brief' : 'Open posting'}
              <ArrowUpRight />
            </a>
          )}
          <button className="minor" disabled={loading} onClick={() => (full ? setFull('') : read())}>
            {loading ? 'Loading…' : full ? 'Hide full text' : 'Read full text'}
          </button>
          <button
            className="minor"
            onClick={() =>
              copy(source.passage)
                .then(() => notify('Passage copied'))
                .catch((e) => notify(problem(e)))
            }
          >
            <Copy />
            Copy passage
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {full && (
          <div className="raw" dir="auto">
            {full}
          </div>
        )}
      </div>
    </div>
  )
}
