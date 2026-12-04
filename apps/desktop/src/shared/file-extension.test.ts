import { it, expect, describe } from 'vitest'

import { extensionOf } from './file-extension'
import { opensAsPdf } from './pdf-file'

describe('extensionOf', () => {
  it('после последней точки имени, строчными, в путях обоих видов', () => {
    expect(extensionOf('docs/report.PDF')).toBe('pdf')
    expect(extensionOf('C:\\Users\\max\\archive.tar.gz')).toBe('gz')
  })

  it('имя без точки и точка только в папке - пусто', () => {
    expect(extensionOf('Makefile')).toBe('')
    expect(extensionOf('assets.pdf/README')).toBe('')
  })
})

describe('opensAsPdf', () => {
  it('PDF по расширению в любом регистре - документом, остальное - нет', () => {
    expect(opensAsPdf('phub-findings/Payment_Hub_375_findings.pdf')).toBe(true)
    expect(opensAsPdf('/tmp/Scan.PDF')).toBe(true)
    expect(opensAsPdf('notes.pdf.md')).toBe(false)
    expect(opensAsPdf('pdf')).toBe(false)
  })
})
