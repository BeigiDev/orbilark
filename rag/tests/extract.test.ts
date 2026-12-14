import { interpreter } from '../server/python.ts'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { extract, maxFileBytes, maxTextLength } from '../server/extract.ts'

test('UTF-8 text imports preserve non-English text and normalize line endings', async () => {
  const csv = 'topic,name\ncareers,نقش'
  for (const ext of ['txt', 'MD', 'csv'])
    assert.equal(await extract('notes.' + ext, Buffer.from('\uFEFFtopic,name\r\ncareers,نقش\r\n')), csv)
  const json = '{"roles":["Designer","Developer"]}'
  assert.equal(await extract('openings.json', Buffer.from(json)), json)
})

test('Empty, binary, malformed and oversized files fail with safe messages', async () => {
  await assert.rejects(extract('file.txt', Buffer.from('   ')), /No readable text/)
  await assert.rejects(extract('file.md', Buffer.from([255])), /UTF-8/)
  await assert.rejects(extract('file.txt', Buffer.from([0])), /binary data/)
  await assert.rejects(extract('file.json', Buffer.from('private')), /JSON syntax/)
  await assert.rejects(extract('file.pdf.zip', Buffer.from('data')), /Choose a/)
  await assert.rejects(extract('file.pdf', Buffer.alloc(maxFileBytes + 1)), /8 MB/)
  await assert.rejects(extract('file.txt', Buffer.alloc(maxTextLength + 1, 'a')), /500,000/)
})

const python = interpreter()
const args = ['-B', '-E', '-P', '-c']
const installed = spawnSync(python, [...args, 'import pypdf, docx']).status === 0
const office = { skip: installed ? false : 'Install requirements-files.txt for PDF and DOCX checks.' }
function document(script: string) {
  return execFileSync(python, [
    ...args,
    'import sys, io\noutput = io.BytesIO()\n' + script + '\nsys.stdout.buffer.write(output.getvalue())',
  ])
}

test('PDF text includes the original page numbers across blank pages', office, async () => {
  const file = document(`
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject, DictionaryObject
writer = PdfWriter()
font = DictionaryObject({NameObject(k): NameObject(v) for k, v in
    [('/Type','/Font'), ('/Subtype','/Type1'), ('/BaseFont','/Helvetica')]})
for text in ['First','', 'Last']:
    page = writer.add_blank_page(300,300)
    content = DecodedStreamObject()
    content.set_data(f'BT /F1 14 Tf 50 50 Td ({text}) Tj ET'.encode())
    page[NameObject('/Contents')] = content
    page[NameObject('/Resources')] = DictionaryObject({
        NameObject('/Font'): DictionaryObject({NameObject('/F1'):font})})
writer.write(output)`)
  assert.equal(await extract('brief.pdf', file), '[Page 1]\nFirst\n\n[Page 3]\nLast')
})

test('DOCX text includes paragraphs and table rows in reading order', office, async () => {
  const file = document(`
import docx
doc = docx.Document()
doc.add_paragraph('Start')
row = doc.add_table(rows=1, cols=2).rows[0]
row.cells[0].text = 'Role'
row.cells[1].text = 'Résumé'
doc.add_paragraph('End')
doc.save(output)`)
  assert.equal(await extract('letter.DOCX', file), 'Start\n\nRole\tRésumé\n\nEnd')
})

test('Invalid PDF, encrypted PDF and excessive archive entries are rejected', office, async () => {
  await assert.rejects(extract('malformed.pdf', Buffer.from('invalid')), /Could not read/)
  const locked = document(`
from pypdf import PdfWriter
doc = PdfWriter()
doc.add_blank_page(300,300)
doc.encrypt("example")
doc.write(output)`)
  await assert.rejects(extract('locked.pdf', locked), /Unlock/)
  const archive = document(`
import zipfile
with zipfile.ZipFile(output, "w") as package:
    for i in range(513):
        package.writestr(str(i), b"")`)
  await assert.rejects(extract('oversized.docx', archive), /too large or complex/)
})
