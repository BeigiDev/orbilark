import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export function interpreter() {
  const windows = process.platform === 'win32'
  const path = fileURLToPath(
    new URL(windows ? '../.venv/Scripts/python.exe' : '../.venv/bin/python', import.meta.url),
  )
  return process.env.ATLAS_PYTHON || (existsSync(path) ? path : windows ? 'python' : 'python3')
}
