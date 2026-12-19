import { it, expect, describe } from 'vitest'

import { readLinkPath } from './link-paths.utils'

describe('путь в адресе ссылки Markdown', () => {
  it('абсолютный путь с пробелами и знаками - файл, место - из хвоста', () => {
    expect(readLinkPath('/Users/max/Downloads/Anexo # 3 firmado.pdf')).toEqual({
      request: { path: '/Users/max/Downloads/Anexo # 3 firmado.pdf' },
      folder: false,
    })
    expect(readLinkPath('/work/app/src/app.ts:52')).toEqual({
      request: { path: '/work/app/src/app.ts', line: 52 },
      folder: false,
    })
    expect(readLinkPath('src/a.ts#L4-L9')).toEqual({
      request: { path: 'src/a.ts', line: 4, endLine: 9 },
      folder: false,
    })
  })

  it('кодировка адреса и file:// - путь буквами', () => {
    expect(readLinkPath('file:///tmp/My%20Report.docx')?.request.path).toBe('/tmp/My Report.docx')
  })

  it('сайт, якорь, почта и другие схемы - не путь', () => {
    expect(readLinkPath('https://example.com/a.ts')).toBeNull()
    expect(readLinkPath('#section')).toBeNull()
    expect(readLinkPath('mailto:someone@example.com')).toBeNull()
    expect(readLinkPath('vscode:extension/x')).toBeNull()
    expect(readLinkPath('/a/b?.ts')).toBeNull()
  })

  it('папка - по слешу на конце; путь Windows с диском - путь', () => {
    expect(readLinkPath('/work/app/src/')?.folder).toBe(true)
    expect(readLinkPath('C:\\work\\app.ts:3')?.request).toEqual({
      path: 'C:\\work\\app.ts',
      line: 3,
    })
  })
})
