import { it, expect, describe } from 'vitest'

import { pastedName, authorProvider, projectFilePaths } from './CardComments.utils'

describe('лог карточки в окне (ADR 0236)', () => {
  it('скриншот из буфера без имени подписан временем, свой файл - своим именем', () => {
    const at = new Date(2026, 11, 18, 9, 5, 7)

    expect(pastedName(new File(['x'], 'image.png', { type: 'image/png' }), at)).toBe(
      'Screenshot 2026-12-18 at 09.05.07.png',
    )
    expect(pastedName(new File(['x'], '', { type: 'image/jpeg' }), at)).toBe(
      'Screenshot 2026-12-18 at 09.05.07.jpg',
    )
    expect(pastedName(new File(['x'], 'report.pdf'), at)).toBe('report.pdf')
  })

  it('автор-ИИ со знакомым провайдером - его значок, незнакомый и человек - нет', () => {
    expect(authorProvider({ kind: 'ai', provider: 'codex' })).toBe('codex')
    expect(authorProvider({ kind: 'ai', provider: 'ai' })).toBeNull()
    expect(authorProvider({ kind: 'person' })).toBeNull()
  })

  it('пути из дерева проекта - абсолютными, папки не прикладываются', () => {
    expect(projectFilePaths('/work/app/', ['src/a.ts', 'docs/', '/img/shot.png'])).toEqual([
      '/work/app/src/a.ts',
      '/work/app/img/shot.png',
    ])
  })
})
