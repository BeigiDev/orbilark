import { interpreter } from './python.ts'
import { execFile } from 'node:child_process'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const maxFileBytes = 8 * 1024 * 1024
export const maxTextLength = 500_000
const parser = fileURLToPath(new URL('./extract.py', import.meta.url))
const tooLarge = 'Split the document into smaller files. Each can contain up to 500,000 characters.'
const missing = 'PDF and DOCX import requires Python and the packages in requirements-files.txt.'
let running = 0

async function parseOffice(kind: 'pdf' | 'docx', data: Buffer) {
  // Avoid concurrent uploads spawning an unbounded number of document parsers.
  if (running >= 2) throw Error('Two files are being processed. Try again shortly.')
  running++
  try {
    return await new Promise<string>((resolve, reject) => {
      const { PATH, HOME, USERPROFILE, SYSTEMROOT } = process.env
      const child = execFile(
        interpreter(),
        ['-B', '-E', '-P', parser, kind],
        {
          env: { PATH, HOME, USERPROFILE, SYSTEMROOT },
          encoding: 'utf8',
          timeout: 15_000,
          killSignal: 'SIGKILL',
          maxBuffer: 4 * maxTextLength,
          windowsHide: true,
        },
        (error, output) => {
          if (!error) return resolve(output)
          if (error.code === 'ENOENT' || error.code === 5) return reject(Error(missing))
          if (error.code === 4) return reject(Error('Unlock the PDF before importing it.'))
          if (error.code === 3 || error.killed || error.signal)
            return reject(Error('The document is too large or complex. Try a smaller section.'))
          reject(Error('Could not read the file. Check its format or export it as plain text.'))
        },
      )
      // Early parser exit can close the pipe before a large write finishes.
      child.stdin?.on('error', () => {}).end(data)
    })
  } finally {
    running--
  }
}

export async function extract(filename: string, data: Buffer): Promise<string> {
  if (data.length > maxFileBytes) throw Error('Choose a file up to 8 MB.')
  const kind = extname(filename).slice(1).toLowerCase()
  let text: string
  if (kind === 'pdf' || kind === 'docx') {
    text = await parseOffice(kind, data)
  } else {
    if (!['txt', 'md', 'csv', 'json'].includes(kind))
      throw Error('Choose a TXT, MD, CSV, JSON, PDF or DOCX file.')
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    } catch {
      throw Error('Save this text file as UTF-8 before importing it.')
    }
    if (text.includes('\0')) throw Error('The file contains binary data. Choose a text file.')
    if (text.length > maxTextLength) throw Error(tooLarge)
    if (kind === 'json') {
      try {
        JSON.parse(text)
      } catch {
        throw Error('Check the JSON syntax before importing this file.')
      }
    }
  }
  text = text.replaceAll('\0', '').replace(/\r\n?/g, '\n').trim()
  if (text.length > maxTextLength) throw Error(tooLarge)
  if (!text) throw Error('No readable text found. For scanned pages, run OCR before uploading.')
  return text
}
