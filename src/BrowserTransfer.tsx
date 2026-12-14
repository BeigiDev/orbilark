import { useRef, useState } from 'react'
import { Download, FolderSync, Upload } from 'lucide-react'
import type { Plan } from './transfer'
import './transfer.css'

export function BrowserTransfer() {
  const input = useRef<HTMLInputElement>(null)
  const [plan, preview] = useState<Plan>()
  const [message, tell] = useState('')
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const { exportBrowser } = await import('./transfer')
      const text = exportBrowser(localStorage)
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'orbilark-browser-' + new Date().toISOString().slice(0, 10) + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
      tell('Export prepared. Keep the downloaded file private.')
    } catch {
      tell('Could not export. Check browser storage and saved data.')
    } finally {
      setBusy(false)
    }
  }
  async function read(file: File) {
    preview(undefined)
    tell('')
    if (file.size > 16 * 1024 * 1024) {
      tell('Choose an Orbilark JSON file up to 16 MB.')
      return
    }
    setBusy(true)
    try {
      const { previewImport } = await import('./transfer')
      const next = previewImport(localStorage, await file.text())
      if (next.writes.length) preview(next)
      else tell('No new records to add. Existing data was kept.')
    } catch {
      tell('Could not read this backup. Check the file format and browser storage.')
    } finally {
      setBusy(false)
    }
  }
  async function restore() {
    if (!plan) return
    setBusy(true)
    try {
      const { commitImport } = await import('./transfer')
      commitImport(localStorage, plan)
      location.reload()
    } catch {
      preview(undefined)
      tell('Import failed. Check free browser storage, close other Orbilark tabs and try again.')
      setBusy(false)
    }
  }
  return (
    <section className="browser-transfer" aria-labelledby="transfer-title">
      <h3 id="transfer-title">
        <FolderSync size={18} />
        Move browser data
      </h3>
      <p>
        Transfer saved searches, layout, Ask Orbilark chats and drafts. Files stay on this device. Use
        only your own private backups.
      </p>
      <input
        hidden
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Browser backup file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void read(file)
        }}
      />
      {!plan ? (
        <div className="transfer-actions">
          <button className="secondary" disabled={busy} onClick={download}>
            <Download size={16} />
            Export JSON
          </button>
          <button className="secondary" disabled={busy} onClick={() => input.current?.click()}>
            <Upload size={16} />
            Import JSON
          </button>
        </div>
      ) : (
        <div className="transfer-review">
          <strong role="status">
            {plan.searches} saved searches · {plan.chats} chats{plan.layout ? ' · Layout' : ''}
          </strong>
          <p>
            {plan.skipped > 0 ? plan.skipped + ' existing items will be skipped. ' : ''}Wait for active
            replies to finish before reloading.
          </p>
          <div className="transfer-actions">
            <button className="primary" disabled={busy} onClick={restore}>
              Add and reload
            </button>
            <button className="text" disabled={busy} onClick={() => preview(undefined)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}
