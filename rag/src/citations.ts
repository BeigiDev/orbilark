import type { Element, ElementContent, Root } from 'hast'

// Let CSS stack comparison rows in narrow chat drawers. Keep the table's
// original headings and cells for large screens and assistive technology.
function labelRows(table: Element) {
  const elements = (node: Element, tag: string) =>
    node.children.filter((c): c is Element => c.type === 'element' && c.tagName === tag)
  const plain = (c: ElementContent): string =>
    c.type === 'text' ? c.value : c.type === 'element' ? c.children.map(plain).join('') : ''
  const head = elements(table, 'thead')[0]
  const row = head && elements(head, 'tr')[0]
  if (!row) return
  const labels = elements(row, 'th').map(plain)
  if (labels.length < 3 || labels.some((label) => !label || label.length > 50 || label.includes('[')))
    return
  table.properties.className = ['atlas-comparison']
  for (const body of elements(table, 'tbody')) {
    for (const row of elements(body, 'tr')) {
      elements(row, 'td').forEach((cell, i) => {
        cell.properties.dataLabel = labels[i]
      })
    }
  }
}

// Operate on parsed text so citations work inside emphasis, lists and tables
// without changing Markdown links, snippets or raw HTML.
export function citationButtons(count: number) {
  function visit(element: Element) {
    if (['a', 'pre', 'code'].includes(element.tagName)) return
    if (element.tagName === 'table') labelRows(element)
    element.children = element.children.flatMap<ElementContent>((child) => {
      if (child.type === 'element') visit(child)
      if (child.type !== 'text' || !child.value.includes('[')) return child
      return child.value.split(/(\[[1-9]\d?\])/).map<ElementContent>((value, index) => {
        const n = Number(value.slice(1, -1))
        if (index % 2 === 0 || n > count) return { type: 'text', value }
        return { type: 'element', tagName: 'button', properties: { value: String(n) }, children: [] }
      })
    })
  }
  return () => (tree: Root) => {
    for (const child of tree.children) if (child.type === 'element') visit(child)
  }
}
