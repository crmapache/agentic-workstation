import { Key } from 'lucide-react'
import { it, expect, describe } from 'vitest'

import type { IconGroup } from './IconField.types'
import { iconRows, filterIcons, gridNextIndex } from './IconField.utils'

const option = (value: string, keywords: string[] = []) => ({
  value,
  label: value,
  icon: Key,
  keywords,
})

const GROUPS: IconGroup[] = [
  { title: 'Services', options: [option('GitHub'), option('AWS', ['amazon web services'])] },
  { title: 'General', options: [option('Key')] },
]

describe('filterIcons', () => {
  it('пустой запрос оставляет всё', () => {
    expect(filterIcons(GROUPS, '  ')).toEqual(GROUPS)
  })

  it('ищет по имени и по словам без регистра, пустая группа пропадает', () => {
    expect(filterIcons(GROUPS, 'GIT').map((group) => group.title)).toEqual(['Services'])
    expect(filterIcons(GROUPS, 'web serv')[0]?.options.map((one) => one.value)).toEqual(['AWS'])
    expect(filterIcons(GROUPS, 'nothing')).toEqual([])
  })
})

describe('iconRows', () => {
  it('строка во всю ширину, потом группы своими рядами', () => {
    expect(iconRows([4, 2], 3, 1)).toEqual([[0], [1, 2, 3], [4], [5, 6]])
    expect(iconRows([2], 3, 0)).toEqual([[0, 1]])
  })
})

describe('gridNextIndex', () => {
  // 0 / 1 2 3 / 4 / 5 6
  const next = gridNextIndex(iconRows([4, 2], 3, 1))

  it('вниз и вверх - в тот же столбец, в коротком ряду - в последний', () => {
    expect(next('ArrowDown', 0, 7)).toBe(1)
    expect(next('ArrowDown', 3, 7)).toBe(4)
    expect(next('ArrowDown', 4, 7)).toBe(5)
    expect(next('ArrowUp', 6, 7)).toBe(4)
    expect(next('ArrowUp', 1, 7)).toBe(0)
  })

  it('по кругу', () => {
    expect(next('ArrowDown', 6, 7)).toBe(0)
    expect(next('ArrowUp', 0, 7)).toBe(5)
    expect(next('ArrowRight', 6, 7)).toBe(0)
    expect(next('ArrowLeft', 0, 7)).toBe(6)
  })

  it('не стрелка и пустая сетка - не трогает', () => {
    expect(next('a', 1, 7)).toBeNull()
    expect(next('ArrowDown', -1, 0)).toBeNull()
  })
})
