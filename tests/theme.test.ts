import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function read(file: string) {
  return readFileSync(new URL('../' + file, import.meta.url), 'utf8')
}

test('Each entry resolves appearance before rendering and Atlas can ship separately', () => {
  for (const name of ['index.html', 'rag/index.html', 'about/index.html']) {
    assert.match(read(name).split('</head>')[0], /<script src="\/theme.js"><\/script>/)
  }
  for (const path of ['public/theme.js', 'src/appearance.css', 'src/Appearance.tsx']) {
    assert.equal(read(path), read('rag/' + path))
  }
})

function start(value: string | null, blocked = false) {
  const page = new EventTarget()
  const media = Object.assign(new EventTarget(), { matches: true })
  const dataset: Record<string, string> = {}
  const document = { documentElement: { dataset, style: {} }, querySelector: () => null }
  const localStorage = {
    getItem() {
      if (blocked) throw Error('Storage disabled')
      return value
    },
    setItem(key: string, next: string) {
      if (blocked) throw Error('Storage disabled')
      assert.equal(key, 'orbilark.theme')
      value = next
    },
  }
  runInNewContext(read('public/theme.js'), {
    window: page,
    document,
    localStorage,
    matchMedia: () => media,
    Event,
  })
  return {
    dataset,
    saved: () => value,
    choose(mode: string) {
      page.dispatchEvent(new CustomEvent('orbilark:choose', { detail: mode }))
    },
    external(mode: string | null) {
      value = mode
      page.dispatchEvent(Object.assign(new Event('storage'), { key: mode ? 'orbilark.theme' : null }))
    },
    change(dark: boolean) {
      media.matches = dark
      media.dispatchEvent(new Event('change'))
    },
  }
}

test('System follows the OS, manual choices persist and another tab can change or clear them', () => {
  const page = start('unknown')
  assert.equal(page.dataset.theme, 'dark')
  page.change(false)
  assert.equal(page.dataset.theme, 'light')
  page.choose('dark')
  assert.equal(page.saved(), 'dark')
  page.change(false)
  assert.equal(page.dataset.theme, 'dark')
  assert.equal(start(page.saved()).dataset.appearance, 'dark')
  page.external('light')
  page.change(true)
  assert.equal(page.dataset.theme, 'light')
  page.external(null)
  assert.equal(page.dataset.theme, 'dark')
  assert.equal(page.dataset.appearance, 'system')
})

test('Disabled storage leaves appearance usable in the current page', () => {
  const page = start(null, true)
  assert.equal(page.dataset.theme, 'dark')
  page.choose('light')
  assert.equal(page.dataset.theme, 'light')
  assert.equal(page.saved(), null)
})
