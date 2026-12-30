import { it, expect, describe } from 'vitest'

import type { LiveView, LiveSource, LivePicture } from '@agentic-workstation/live-view/view'

import { LiveDesk } from './live-desk'
import type { LiveLook, LiveSourcePort } from './live-view.types'
import { RESTING_MS } from './live-watch'

const JPEG = new Uint8Array([1])

class FakeSource implements LiveSourcePort {
  now: LiveLook | null = null
  takers: ((picture: LivePicture) => void)[] = []
  private listener: (conversationId: string) => void = () => undefined

  constructor(readonly kind: LiveSource) {}

  look = () => this.now
  open = (_id: string, _wish: unknown, take: (picture: LivePicture) => void) => {
    this.takers.push(take)

    return () => {
      this.takers = this.takers.filter((one) => one !== take)
    }
  }
  onChange = (listener: (conversationId: string) => void) => {
    this.listener = listener

    return () => undefined
  }
  turn(now: LiveLook | null) {
    this.now = now
    this.listener('c1')
  }
  shoot(jpeg: Uint8Array | null = JPEG) {
    for (const take of this.takers) take({ jpeg, pointer: null })
  }
}

const PAGE: LiveLook = { isPaused: false, title: 'Tickets', host: 'renfe.com' }

const setup = () => {
  const computer = new FakeSource('computer')
  const browser = new FakeSource('browser')
  const timers: { run: () => void; ms: number }[] = []
  let isWorking = true
  const desk = new LiveDesk(
    [computer, browser],
    () => isWorking,
    (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => {
        timers.splice(timers.indexOf(entry), 1)
      }
    },
  )
  const views: (LiveView | null)[] = []
  const pictures: LivePicture[] = []
  const close = desk.watch('c1', {
    wish: { width: 960, gapMs: () => 70 },
    view: (view) => views.push(view),
    picture: (picture) => pictures.push(picture),
  })
  const endTurn = () => {
    isWorking = false
    desk.conversationsChanged()
  }

  return { computer, browser, timers, desk, views, pictures, close, endTurn }
}

describe('LiveDesk', () => {
  it('окошко встаёт с первым кадром и уже с подписью', () => {
    const { browser, views, pictures } = setup()

    browser.turn(PAGE)
    expect(views).toEqual([])

    browser.shoot()
    expect(views).toEqual([
      { source: 'browser', state: 'live', title: 'Tickets', host: 'renfe.com' },
    ])
    expect(pictures).toHaveLength(1)
  })

  it('ИИ отошёл - стоит последний кадр, потом окошко уходит', () => {
    const { browser, views, timers } = setup()

    browser.turn(PAGE)
    browser.shoot()
    browser.turn(null)

    expect(views.at(-1)).toMatchObject({ state: 'resting', title: 'Tickets' })
    expect(browser.takers).toEqual([])
    expect(timers.map(({ ms }) => ms)).toEqual([RESTING_MS])

    timers[0]?.run()
    expect(views.at(-1)).toBeNull()
  })

  it('вернулся к странице - срок снят, окошко живое с нового кадра', () => {
    const { browser, views, timers } = setup()

    browser.turn(PAGE)
    browser.shoot()
    browser.turn(null)
    browser.turn(PAGE)
    expect(views.at(-1)).toMatchObject({ state: 'resting' })

    browser.shoot()
    expect(views.at(-1)).toMatchObject({ state: 'live' })
    expect(timers).toEqual([])
  })

  it('взялся за экран - картинка с экрана, вкладка молчит; отпустил - снова вкладка', () => {
    const { browser, computer, views } = setup()

    browser.turn(PAGE)
    browser.shoot()
    computer.turn({ isPaused: false, title: '', host: '' })
    expect(browser.takers).toEqual([])
    // До первого кадра экрана стоит кадр страницы, а не пустая рамка.
    expect(views.at(-1)).toMatchObject({ source: 'browser', state: 'resting' })

    computer.shoot()
    expect(views.at(-1)).toMatchObject({ source: 'computer', state: 'live' })

    computer.turn({ isPaused: true, title: '', host: '' })
    expect(views.at(-1)).toMatchObject({ source: 'computer', state: 'paused' })

    computer.turn(null)
    browser.shoot()
    expect(views.at(-1)).toMatchObject({ source: 'browser', state: 'live' })
  })

  it('ход кончился - окошка нет сразу', () => {
    const { browser, views, endTurn, timers } = setup()

    browser.turn(PAGE)
    browser.shoot()
    browser.turn(null)
    endTurn()

    expect(views.at(-1)).toBeNull()
    expect(timers).toEqual([])
  })

  it('перестали смотреть - источник молчит', () => {
    const { browser, close } = setup()

    browser.turn(PAGE)
    expect(browser.takers).toHaveLength(1)
    close()
    expect(browser.takers).toEqual([])
  })
})
