import { useEffect, useId, useRef, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import './appearance.css'

const modes = { light: Sun, dark: Moon, system: Monitor }
type Mode = keyof typeof modes
const readMode = () => (document.documentElement.dataset.appearance || 'system') as Mode

export function Appearance() {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [mode, setMode] = useState(readMode)
  const [open, setOpen] = useState(false)
  const Icon = modes[mode]
  useEffect(() => {
    function refresh() {
      setMode(readMode())
    }
    window.addEventListener('orbilark:appearance', refresh)
    return () => window.removeEventListener('orbilark:appearance', refresh)
  }, [])
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="appearance" ref={ref}>
      <button
        type="button"
        ref={trigger}
        className="appearance-trigger"
        title={'Appearance · ' + mode}
        aria-label={'Appearance, ' + mode}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon size={20} aria-hidden />
      </button>
      {open && (
        <div className="appearance-options" id={id} role="group" aria-label="Color theme">
          <strong>Appearance</strong>
          {(Object.keys(modes) as Mode[]).map((value) => {
            const Symbol = modes[value]
            return (
              <button
                type="button"
                key={value}
                aria-pressed={mode === value}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('orbilark:choose', { detail: value }))
                  setOpen(false)
                  trigger.current?.focus()
                }}
              >
                <Symbol size={17} aria-hidden />
                {value[0].toUpperCase() + value.slice(1)}
                {mode === value && <Check size={16} aria-hidden />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
