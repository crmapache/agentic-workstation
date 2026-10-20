import { it, expect, describe } from 'vitest'

import { IMPROVE_INSTRUCTIONS } from '@shared/claude-draft'

import { improveBody } from './improve-body'

describe('текст для переписчика', () => {
  it('встроенные инструкции, маркеры и черновик последним', () => {
    const body = improveBody(
      { draft: 'fix [[1]]', attachments: ['[[1]] - the file a.ts'], rejected: [] },
      '',
    )

    expect(body.startsWith(IMPROVE_INSTRUCTIONS)).toBe(true)
    expect(body).toContain('[[1]] - the file a.ts\n')
    expect(body.endsWith('<<<DRAFT\nfix [[1]]\nDRAFT>>>\n')).toBe(true)
    expect(body).not.toContain('TURNED DOWN')
  })

  it('своя инструкция заменяет встроенную, отвергнутые - последние четыре', () => {
    const body = improveBody(
      { draft: 'x', attachments: [], rejected: ['a', 'b', 'c', 'd', 'e'] },
      'Make it short',
    )

    expect(body.startsWith('Make it short\n\n')).toBe(true)
    expect(body).not.toContain(IMPROVE_INSTRUCTIONS)
    expect(body).not.toContain('<<<TURNED DOWN 5')
    expect(body).toContain('<<<TURNED DOWN 1\nb\nTURNED DOWN 1>>>')
    expect(body.indexOf('TURNED DOWN')).toBeLessThan(body.indexOf('<<<DRAFT'))
  })
})
