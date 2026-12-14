import { Languages } from 'lucide-react'
import type { Job } from '../shared/model'

const languages = new Intl.DisplayNames('en', { type: 'language' })
export function languageName(code: string) {
  return /^[a-z]{2,3}$/.test(code) ? (languages.of(code) ?? code) : code
}

export type Reading = { original: boolean; toggle: () => void }

// Keep the card and the open project in the same language. Only the title and
// brief are translated. Preserve source-specific currencies, skills and names.
export function briefText(job: Job, original: boolean) {
  const translated = job.original && !original
  const text = original && job.original ? job.original : job
  return {
    title: text.title,
    description: text.description,
    language: translated ? 'en' : job.language || undefined,
  }
}

export function BriefLanguage({ job, reading }: { job: Job; reading: Reading }) {
  if (!job.language || job.language === 'en') return null
  const language = languageName(job.language)
  if (!job.original)
    return (
      <span className="brief-language">
        <Languages size={16} aria-hidden />
        {language} · {job.active ? 'Translation pending' : 'Original'}
      </span>
    )
  return (
    <button
      className="brief-language"
      onClick={reading.toggle}
      title={reading.original ? 'Show English translation' : 'Show original in ' + language}
    >
      <Languages size={16} aria-hidden />
      {reading.original ? 'Show English' : 'Show original (' + language + ')'}
    </button>
  )
}
