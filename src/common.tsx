import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight, Bookmark, X } from 'lucide-react'
import type { Job } from '../shared/model'
import { brandMarks } from './brandMarks'

export const number = (n: number) => n.toLocaleString('en-US')
export function age(date?: string | null) {
  if (!date) return 'Undated'
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 60000))
  if (min < 1) return 'Just now'
  if (min < 60) return min + 'm ago'
  if (min < 1440) return Math.floor(min / 60) + 'h ago'
  if (min < 43200) return Math.floor(min / 1440) + 'd ago'
  return new Date(date).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
}

export async function api<T>(
  url: string,
  body?: unknown,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await fetch('/api/' + url, {
    method,
    signal,
    ...(body
      ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } }
      : {}),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Something went wrong. Please retry.')
  return result
}

export function saveLocal(name: string, value: unknown) {
  localStorage.setItem('rove-' + name, JSON.stringify(value))
}
export function local<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('rove-' + name) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}

export function Mark({ name }: { name: string }) {
  const icon = Object.hasOwn(brandMarks, name) && brandMarks[name]
  const colors = ['#291c4b', '#b44423', '#6542ce', '#17756d', '#3f5cb3', '#202125', '#ab3772', '#216d9f']
  const bg = colors[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % colors.length]
  return (
    <span aria-hidden className="mark" style={{ background: icon ? '#fff' : bg }}>
      {icon ? (
        <svg viewBox="0 0 24 24" fill={icon.color}>
          <path d={icon.path} />
        </svg>
      ) : (
        name
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0])
          .join('')
          .toUpperCase()
      )}
    </span>
  )
}

export function SourceLink({ job }: { job: Job }) {
  return (
    <a className="source-link" href={job.url} rel="noreferrer" target="_blank">
      {job.sourceName}
      <ArrowUpRight size={14} />
    </a>
  )
}

export function Save({ job, onClick }: { job: Job; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={'icon ' + (job.saved ? 'selected' : '')}
      aria-label={(job.saved ? 'Unsave ' : 'Save ') + job.title}
      title={job.saved ? 'Remove from saved' : 'Save job'}
      aria-pressed={job.saved}
    >
      <Bookmark fill={job.saved ? 'currentColor' : 'none'} size={21} />
    </button>
  )
}

export function Dialog({
  title,
  children,
  close,
  kind = 'drawer',
}: {
  title: string
  children: ReactNode
  close: () => void
  kind?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={kind}
      aria-label={title}
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <div className="dialog-inside">
        <div className="dialog-title">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
