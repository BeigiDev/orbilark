import { useEffect, useRef, useState } from 'react'
import { api } from './common'
import {
  fresh,
  persist,
  question,
  replyLine,
  restoreThreads,
  type JobRef,
  type Thread,
  type ChatLine,
} from './conversations'
import type { Search, Reply } from '../shared/model'

export interface Entry {
  job?: JobRef
}

// Keep requests alive while the drawer is closed. Every completion is addressed
// to its original conversation, including after switching jobs or starting fresh.
export function useConversations(entry: Entry, filters: Search, useResponses: boolean) {
  const [chats, setChats] = useState<Thread[]>(() => {
    let restored: Thread[] = []
    try {
      restored = restoreThreads(window.localStorage)
    } catch {
      /* In-memory mode */
    }
    if (!restored.some((t) => t.job?.id === entry.job?.id)) restored.unshift(fresh(entry.job))
    return restored
  })
  const store = useRef(chats)
  const [id, select] = useState(() => chats.find((t) => t.job?.id === entry.job?.id)!.id)
  const previousEntry = useRef(entry)
  const requests = useRef(new Map<string, AbortController>())
  const [problem, setProblem] = useState('')
  const thread = chats.find((t) => t.id === id)!
  function commit(t: Thread, remove = false) {
    const others = store.current.filter((x) => x.id !== t.id)
    store.current = remove ? others : [t, ...others]
    setChats(store.current)
    try {
      persist(window.localStorage, t, remove)
      if (remove) setProblem('')
    } catch {
      setProblem(
        remove
          ? 'Could not remove this chat from browser storage.'
          : 'Storage unavailable. Changes are only in this tab.',
      )
    }
  }
  function change(target: string, update: (t: Thread) => Thread) {
    const t = store.current.find((x) => x.id === target)
    if (t) commit(update(t))
  }
  function switchTo(t: Thread) {
    if (!store.current.includes(t)) {
      store.current = [
        t,
        ...store.current.filter((x) => x.messages.length || x.draft || x.name || x.pinned),
      ]
      setChats(store.current)
    }
    select(t.id)
  }
  function start(job?: JobRef) {
    switchTo(fresh(job))
  }
  useEffect(() => {
    if (previousEntry.current === entry) return
    previousEntry.current = entry
    if (thread.job?.id !== entry.job?.id) {
      const target = store.current.find((x) => x.job?.id === entry.job?.id)
      switchTo(target || fresh(entry.job))
    }
  }, [entry, thread.job?.id])

  function finish(target: string, controller: AbortController, line: ChatLine) {
    if (requests.current.get(target) !== controller) return
    requests.current.delete(target)
    change(target, (t) => ({ ...t, messages: [...t.messages, line], updated: Date.now() }))
  }
  function stop() {
    const controller = requests.current.get(id)
    if (!controller) return
    controller.abort()
    finish(id, controller, { role: 'stopped', at: Date.now(), text: 'Response stopped.' })
  }
  function remove(target: Thread) {
    requests.current.get(target.id)?.abort()
    requests.current.delete(target.id)
    commit(target, true)
    if (id === target.id) start()
  }
  async function send(input: string, retry = false) {
    const text = input.trim()
    if (!text || text.length > 1200 || requests.current.has(id)) return
    const base = retry ? { ...thread, messages: thread.messages.slice(0, -2) } : thread
    const controller = new AbortController()
    requests.current.set(id, controller)
    const at = Date.now()
    const user: ChatLine = { role: 'user', text, at }
    commit({
      ...base,
      draft: retry || input !== thread.draft ? thread.draft : '',
      updated: at,
      messages: [...base.messages, user],
    })
    try {
      const payload = question(base, text, filters, useResponses)
      const result = await api<Reply>('chat', payload, 'POST', controller.signal)
      finish(id, controller, replyLine(result))
    } catch {
      finish(id, controller, {
        role: 'error',
        at: Date.now(),
        text: 'Couldn’t load the reply. Check your connection and try again.',
      })
    }
  }
  function draft(text: string) {
    change(id, (t) => ({ ...t, draft: text, updated: Date.now() }))
  }
  return {
    thread,
    chats,
    problem,
    start,
    select,
    send,
    stop,
    remove,
    draft,
    change,
    busy: requests.current.has(id),
  }
}
