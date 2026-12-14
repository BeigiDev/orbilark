import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

// The presentation site has its own entry, a relative base and a small asset allowlist.
// It can be copied to any subdirectory without deploying the workspace or a server.
export default defineConfig({
  root: 'about',
  base: './',
  envDir: false,
  publicDir: '../public',
  plugins: [
    react(),
    {
      name: 'site-assets',
      generateBundle() {
        for (const font of ['manrope', 'dm-sans']) {
          this.emitFile({
            type: 'asset',
            fileName: 'licenses/' + font + '.txt',
            source: readFileSync('node_modules/@fontsource-variable/' + font + '/LICENSE'),
          })
        }
        for (const fileName of ['theme.js', 'orbilark.svg', 'dusk.webp', 'daybreak.webp']) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync('public/' + fileName) })
        }
      },
    },
  ],
  build: { outDir: '../dist/about', emptyOutDir: true, copyPublicDir: false },
})
