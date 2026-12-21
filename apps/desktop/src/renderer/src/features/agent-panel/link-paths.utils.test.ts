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
    expect(readLinkPath('file://localhost/tmp/a%23b.md')?.request.path).toBe('/tmp/a#b.md')
    expect(readLinkPath('file:///C:/work/app.ts')?.request.path).toBe('C:/work/app.ts')
  })

  it('якорь адреса file:// - строка кода, а раздел страницы - сам файл', () => {
    expect(readLinkPath('file:///work/a.ts#L4-L9')?.request).toEqual({
      path: '/work/a.ts',
      line: 4,
      endLine: 9,
    })
    expect(readLinkPath('file:///work/flow.html#layers')?.request).toEqual({
      path: '/work/flow.html',
    })
  })

  it('чужой компьютер в file:// - не ссылка', () => {
    expect(readLinkPath('file://attacker.example/share/a.ts')).toBeNull()
    expect(readLinkPath('file:////attacker.example/share/a.ts')).toBeNull()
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
