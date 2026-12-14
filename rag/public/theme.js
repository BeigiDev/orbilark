// Run before first paint, even if the user blocks persistent storage.
;(() => {
  const key = 'orbilark.theme'
  const root = document.documentElement
  const system = matchMedia('(prefers-color-scheme: dark)')
  function apply(value) {
    const mode = value === 'light' || value === 'dark' ? value : 'system'
    const dark = mode === 'system' ? system.matches : mode === 'dark'
    root.dataset.appearance = mode
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.colorScheme = root.dataset.theme
    const bar = document.querySelector('meta[name="theme-color"]')
    if (bar) bar.content = dark ? '#12121d' : '#f7f7fb'
    window.dispatchEvent(new Event('orbilark:appearance'))
  }
  function load() {
    try {
      apply(localStorage.getItem(key))
    } catch {
      apply('system')
    }
  }
  load()
  system.addEventListener('change', () => apply(root.dataset.appearance))
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) load()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) load()
  })
  window.addEventListener('orbilark:choose', (event) => {
    apply(event.detail)
    try {
      localStorage.setItem(key, root.dataset.appearance)
    } catch {
      // The selected mode still works for this page.
    }
  })
})()
