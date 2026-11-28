import { it, expect, describe } from 'vitest'

import { createBorrow } from './cg-borrow'

/** Курсор, его перенос и стрелка человека - подставные, с журналом. */
const setup = (canHide = true) => {
  const log: string[] = []
  const borrow = createBorrow({
    cursor: () => ({ x: 40, y: 50 }),
    warp: (at) => log.push(`warp ${at.x},${at.y}`),
    drain: () => {
      log.push('drain')

      return Promise.resolve()
    },
    system: {
      hide: () => {
        log.push('hide')

        return canHide
      },
      show: () => log.push('show'),
    },
  })

  return { borrow, log }
}

describe('одолжить курсор человека на миг нажатия (ADR 0139)', () => {
  // Без паузы последнее нажатие из очереди уводило курсор обратно в точку ИИ.
  it('прячет стрелку, отдаёт работе, ждёт очередь событий и ставит курсор туда, где он был', async () => {
    const { borrow, log } = setup()

    await expect(
      borrow(() => {
        log.push('work')

        return Promise.resolve(7)
      }),
    ).resolves.toBe(7)
    expect(log).toEqual(['hide', 'work', 'drain', 'warp 40,50', 'show'])
  })

  it('возвращает курсор и стрелку и при обрыве работы', async () => {
    const { borrow, log } = setup()

    await expect(borrow(() => Promise.reject(new Error('stop')))).rejects.toThrow('stop')
    expect(log).toEqual(['hide', 'drain', 'warp 40,50', 'show'])
  })

  it('не дала система спрятать стрелку - нажатие всё равно идёт, лишнего show нет', async () => {
    const { borrow, log } = setup(false)

    await borrow(() => Promise.resolve())
    expect(log).toEqual(['hide', 'drain', 'warp 40,50'])
  })
})
