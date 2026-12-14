import { useMemo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { JobRef } from './conversations'
import { citationButtons } from './citations'
import './reply-text.css'

// The model can repeat untrusted posting content. Keep remote resources out of
// the conversation and require an explicit click to leave the dashboard.
function safeLink(value: string) {
  if (!/^https?:\/\//i.test(value)) return
  try {
    const url = new URL(value)
    if (!url.username && !url.password) return url.href
  } catch {
    // Malformed links still display their text.
  }
}

const components: Components = {
  img: ({ alt }) => <>{alt}</>,
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer" dir="auto">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
  p: ({ children }) => <p dir="auto">{children}</p>,
  ul: ({ children }) => <ul dir="auto">{children}</ul>,
  ol: ({ start, children }) => (
    <ol dir="auto" start={start}>
      {children}
    </ol>
  ),
  blockquote: ({ children }) => <blockquote dir="auto">{children}</blockquote>,
  pre: ({ children }) => (
    <pre dir="ltr" tabIndex={0}>
      {children}
    </pre>
  ),
  table: ({ children, className }) => (
    <div className="reply-table" role="region" aria-label="Table in reply" tabIndex={0}>
      <table dir="auto" className={className}>
        {children}
      </table>
    </div>
  ),
}

export function ReplyText({
  text,
  jobs,
  open,
}: {
  text: string
  jobs?: JobRef[]
  open: (id: number) => void
}) {
  // Avoid re-parsing every reply while typing into the composer.
  return useMemo(
    () => (
      <div className="reply-text" dir="auto">
        <Markdown
          skipHtml
          remarkPlugins={[remarkGfm]}
          rehypePlugins={jobs?.length ? [citationButtons(jobs.length)] : []}
          urlTransform={safeLink}
          components={{
            ...components,
            button: ({ value }) => {
              const job = jobs?.[Number(value) - 1]
              if (!job) return null
              const label = `View listing ${value}, ${job.title} at ${job.company}`
              return (
                <button
                  type="button"
                  className="job-ref"
                  title={label}
                  aria-label={label}
                  onClick={() => open(job.id)}
                >
                  {value}
                </button>
              )
            },
          }}
        >
          {text}
        </Markdown>
      </div>
    ),
    [text, jobs, open],
  )
}
