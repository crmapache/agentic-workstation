import { it, expect } from 'vitest'

import { htmlOf, withBridge } from './canvas-pages'

it('мост встаёт сразу за doctype, где бы его ни написали', () => {
  const tag = '<script src="/v/.aw/bridge.js"></script>'
  const bridge = '/v/.aw/bridge.js'

  expect(withBridge('<!doctype html><html><head>', bridge)).toBe(
    `<!doctype html>${tag}<html><head>`,
  )
  expect(withBridge('\uFEFF\n<!-- a <head> --><!DOCTYPE HTML>\n<p>', bridge)).toBe(
    `\uFEFF\n<!-- a <head> --><!DOCTYPE HTML>${tag}\n<p>`,
  )
  expect(withBridge('<p>text</p>', bridge)).toBe(`${tag}<p>text</p>`)
})

it('снимок DOM с сотнями комментариев подряд главный процесс не вешает', () => {
  const html = `${'<!---->'.repeat(5000)}<div>text</div>`
  const startedAt = performance.now()

  expect(withBridge(html, 'b.js')).toBe(`<script src="b.js"></script>${html}`)
  expect(withBridge(`${'<!---->'.repeat(5000)}<!doctype html><p>`, 'b.js')).toContain(
    '<!doctype html><script',
  )
  expect(performance.now() - startedAt).toBeLessThan(500)
})

it('разметка в UTF-16 и с меткой порядка байтов читается словами', () => {
  const text = '<p>текст</p>'

  expect(htmlOf(Buffer.from(`\uFEFF${text}`, 'utf16le'))).toBe(text)
  expect(htmlOf(Buffer.from(`\uFEFF${text}`, 'utf8'))).toBe(text)
  expect(htmlOf(Buffer.from(text))).toBe(text)
})
