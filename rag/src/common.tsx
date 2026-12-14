import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Message } from '../shared/model'

export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  signal?: AbortSignal,
): Promise<T> {
  const binary = body instanceof File
  const response = await fetch('/api/' + path, {
    method,
    signal,
    headers: { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' },
    body: binary ? body : JSON.stringify(method === 'DELETE' ? {} : body),
  })
  const data = await response.json().catch(() => {
    throw Error('Could not read the server response.')
  })
  if (!response.ok) throw Error(data.error || 'Request failed. Try again.')
  return data
}

export const fmt = (n: number) => n.toLocaleString('en-US')
export const date = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
export const problem = (e: unknown) => (e instanceof Error ? e.message : 'Could not connect to Atlas.')
export function external(href?: string) {
  if (!href) return
  try {
    const url = new URL(href)
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    return
  }
}

export function asText(message: Message) {
  return [
    message.text,
    ...(message.sources || []).map(
      (source, i) =>
        '[' +
        (i + 1) +
        '] ' +
        source.title +
        ' · Passage ' +
        source.section +
        '\n' +
        source.passage +
        '\n' +
        (external(source.url) || ''),
    ),
  ].join('\n\n')
}

export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    const temp = document.createElement('textarea')
    temp.value = value
    temp.className = 'copy-target'
    const focus = document.activeElement
    ;(document.querySelector('dialog[open]') || document.body).append(temp)
    try {
      temp.select()
      if (!document.execCommand('copy')) throw Error('Select the text to copy it.')
    } finally {
      temp.remove()
      if (focus instanceof HTMLElement) focus.focus()
    }
  }
}

export function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const node = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = node.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={node}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.currentTarget === event.target) {
          const rect = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            close()
        }
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      <div className="dialog-content">{children}</div>
    </dialog>
  )
}
