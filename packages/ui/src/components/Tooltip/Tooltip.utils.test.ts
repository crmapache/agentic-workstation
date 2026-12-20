import { it, vi, expect, describe } from 'vitest'

import { raiseTip } from './Tooltip.utils'

const tip = (showPopover: () => void, isOpen = false) =>
  ({ matches: () => isOpen, showPopover }) as unknown as HTMLElement

describe('подсказка в верхнем слое', () => {
  it('закрытая показывается, открытая не трогается', () => {
    const show = vi.fn()

    expect(raiseTip(tip(show))).toBe(true)
    expect(raiseTip(tip(show, true))).toBe(true)
    expect(show).toHaveBeenCalledTimes(1)
  })

  it('посреди закрытия меню - не сейчас, а не падение; чужая ошибка не глотается', () => {
    const busy = () => {
      throw new DOMException('during another show operation', 'InvalidStateError')
    }
    const broken = () => {
      throw new TypeError('no popover')
    }

    expect(raiseTip(tip(busy))).toBe(false)
    expect(() => raiseTip(tip(broken))).toThrow(TypeError)
  })
})
