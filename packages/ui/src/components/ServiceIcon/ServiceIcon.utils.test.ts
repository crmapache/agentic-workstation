import { it, expect, describe } from 'vitest'

import { grammarProblems } from '../../../scripts/service-icon-grammar.mjs'
import { SERVICE_ICON_SET } from './service-icon-set.generated'
import { serviceLook } from './ServiceIcon.utils'

describe('набор логотипов', () => {
  it('каждый рисунок по правилам набора: сетка, величина, середина, без заливок', () => {
    const problems = Object.entries(SERVICE_ICON_SET).flatMap(([id, { nodes }]) =>
      grammarProblems(nodes).map((problem) => `${id}: ${problem}`),
    )

    expect(Object.keys(SERVICE_ICON_SET).length).toBeGreaterThan(100)
    expect(problems).toEqual([])
  })

  it('правила ловят мелкое, съехавшее, вылезшее и залитое', () => {
    expect(grammarProblems([['circle', { cx: 12, cy: 12, r: 4 }]])[0]).toContain('мельче')
    expect(grammarProblems([['circle', { cx: 14, cy: 12, r: 8 }]])[0]).toContain('не по центру')
    expect(grammarProblems([['path', { d: 'M1 12h22' }]])[0]).toContain('выходит')
    expect(
      grammarProblems([['circle', { cx: 12, cy: 12, r: 9, fill: 'currentColor' }]])[0],
    ).toContain('заливка')
    expect(grammarProblems([['g', {}]])[0]).toContain('<g>')
  })
})

describe('serviceLook', () => {
  it('один и тот же компонент на каждый вызов, незнакомый - null', () => {
    expect(serviceLook('github')).not.toBeNull()
    expect(serviceLook('github')).toBe(serviceLook('github'))
    expect(serviceLook('constructor')).toBeNull()
  })
})
