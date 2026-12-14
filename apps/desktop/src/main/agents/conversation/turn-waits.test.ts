import { it, expect, describe } from 'vitest'

import { TurnWaits } from './turn-waits'

describe('ожидание конца хода', () => {
  it('хода нет - сразу да', async () => {
    expect(await new TurnWaits().idle(() => false, 10)).toBe(true)
  })

  it('ход кончился - да', async () => {
    const waits = new TurnWaits()
    let active = true
    const idle = waits.idle(() => active, 1000)

    active = false
    waits.release()

    expect(await idle).toBe(true)
  })

  it('конец хода тут же начал следующий («отправить сейчас») - ждёт дальше, а не режет', async () => {
    const waits = new TurnWaits()
    const idle = waits.idle(() => true, 30)

    waits.release()

    expect(await idle).toBe(false)
  })
})
