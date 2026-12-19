import { it, expect, describe } from 'vitest'

import { ComputerDesk } from './computer-desk'
import type { DeskView, DeskClock } from './computer-desk'

/** Таймеры, которые срабатывают только по команде теста. */
const manualClock = () => {
  const timers = new Map<number, () => void>()
  let next = 0
  const clock: DeskClock = {
    setTimeout: (run) => {
      next += 1
      timers.set(next, run)

      return next
    },
    clearTimeout: (timer) => {
      timers.delete(timer as number)
    },
  }

  return { clock, fireAll: () => [...timers.values()].forEach((run) => run()) }
}

const setup = () => {
  const views: (DeskView | null)[] = []
  const { clock, fireAll } = manualClock()
  const desk = new ComputerDesk((view) => views.push(view), clock)

  return { desk, views, fireAll }
}

/** Дать очереди стола дойти до работы. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const CLICK = { kind: 'intent', text: 'Opening the menu' } as const

const call = (key: string) => ({ key, label: `project ${key}`, step: CLICK, signal: undefined })

/** Работа, которая ждёт, пока тест её отпустит или её оборвут. */
const held = () => {
  let finish = () => undefined as void
  const work = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      finish = () => resolve('done')
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    })

  return { work, finish: () => finish() }
}

describe('computer desk', () => {
  it('shows the capsule while a conversation holds the computer and hides it after a quiet minute', async () => {
    const { desk, views, fireAll } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))

    expect(desk.view()).toEqual({ state: 'ready', activity: null, ask: null })
    expect(views).toContainEqual({ state: 'working', activity: CLICK, ask: null })

    fireAll()

    expect(desk.view()).toBeNull()
  })

  // ADR 0247: рука спрашивает стол, держит ли отправку код у идущего вызова.
  it('knows whether the holder is a goal whose sending the IDE guards', async () => {
    const { desk } = setup()
    const seen: boolean[] = []

    await desk.run({ ...call('a'), guardsSends: true }, () => {
      seen.push(desk.guardsSends)

      return Promise.resolve(1)
    })
    await desk.run(call('a'), () => {
      seen.push(desk.guardsSends)

      return Promise.resolve(1)
    })

    expect(seen).toEqual([true, false])
  })

  it('shows what the model said between steps, and drops it when the next step starts', async () => {
    const { desk } = setup()
    const step = held()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.heard('b', 'Someone else')
    desk.heard('a', 'The menu is open.')

    expect(desk.view()).toEqual({
      state: 'ready',
      activity: { kind: 'said', text: 'The menu is open.' },
      ask: null,
    })

    const running = desk.run(call('a'), step.work)

    await settle()

    expect(desk.view()).toEqual({ state: 'working', activity: CLICK, ask: null })

    step.finish()
    await running

    expect(desk.view()).toEqual({ state: 'ready', activity: null, ask: null })
  })

  it('tells another conversation that the computer is busy', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))

    await expect(desk.run(call('b'), () => Promise.resolve(2))).rejects.toMatchObject({
      code: 'busy',
    })
  })

  it('pause stops the running action, and the next call waits for resume', async () => {
    const { desk } = setup()
    const first = held()
    const running = desk.run(call('a'), first.work)

    await settle()
    desk.pause()

    await expect(running).rejects.toMatchObject({ code: 'paused' })
    expect(desk.view()?.state).toBe('paused')

    let isDone = false
    const next = desk
      .run(call('a'), (_signal, pausedMs) => Promise.resolve(pausedMs))
      .then((pausedMs) => {
        isDone = true

        return pausedMs
      })

    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(isDone).toBe(false)

    desk.resume()

    // Работа узнаёт, сколько простояла на паузе: экран за это время мог поменяться.
    expect(await next).toBeGreaterThan(0)
  })

  it('stop during a call is told to that call, and the next call starts afresh', async () => {
    const { desk } = setup()
    const first = held()
    const running = desk.run(call('a'), first.work)

    await settle()

    // По этому ключу Stop в капсуле останавливает и ход разговора (ComputerRuntime.onStopped).
    expect(desk.holding).toBe('a')

    desk.stop()

    await expect(running).rejects.toMatchObject({ code: 'stopped' })
    expect(desk.view()).toBeNull()
    expect(desk.holding).toBeNull()
    await expect(desk.run(call('a'), () => Promise.resolve(2))).resolves.toBe(2)
  })

  it('stop between calls is told once, to the next call', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.stop()

    await expect(desk.run(call('a'), () => Promise.resolve(2))).rejects.toMatchObject({
      code: 'stopped',
    })
    await expect(desk.run(call('a'), () => Promise.resolve(3))).resolves.toBe(3)
  })

  // ADR 0150: пауза звонка живёт со звонком - конец хода и простой её не снимают.
  it('a paused call holds its calls through the end of the turn until the call goes on', async () => {
    const { desk } = setup()
    let isWorked = false

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.holdFor('a')
    expect(desk.view()).toEqual({ state: 'paused', activity: null, ask: null })

    desk.idle('a')
    expect(desk.view()).toBeNull()

    const next = desk.run(call('a'), () => {
      isWorked = true

      return Promise.resolve(2)
    })

    await settle()
    expect(isWorked).toBe(false)
    expect(desk.view()).toEqual({ state: 'paused', activity: null, ask: null })

    desk.holdFor(null)
    await expect(next).resolves.toBe(2)
  })

  it('a paused call waits as long as the call stays paused, with no limit', async () => {
    const { desk, fireAll } = setup()
    let isSettled = false

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.holdFor('a')

    const waiting = desk
      .run(call('a'), () => Promise.resolve(2))
      .finally(() => {
        isSettled = true
      })

    await settle()
    fireAll()
    await settle()
    expect(isSettled).toBe(false)

    desk.holdFor(null)
    await expect(waiting).resolves.toBe(2)
  })

  it('a paused call stops its running action but not the calls of another chat', async () => {
    const { desk } = setup()
    const first = held()
    const running = desk.run(call('a'), first.work)

    await settle()
    desk.holdFor('a')
    await expect(running).rejects.toMatchObject({ code: 'paused' })

    desk.idle('a')
    await expect(desk.run(call('b'), () => Promise.resolve(3))).resolves.toBe(3)
  })

  it('turning the connector off during a pause cuts the waiting call before it works', async () => {
    const { desk } = setup()
    let isWorked = false

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.pause()

    const waiting = desk.run(call('a'), () => {
      isWorked = true

      return Promise.resolve(2)
    })

    await settle()
    desk.dispose()

    await expect(waiting).rejects.toMatchObject({ code: 'cancelled' })
    expect(isWorked).toBe(false)
    expect(desk.view()).toBeNull()
  })

  it('a call cancelled during a pause gives up and never works', async () => {
    const { desk } = setup()
    const cancel = new AbortController()
    let isWorked = false

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.pause()

    const waiting = desk.run({ ...call('a'), signal: cancel.signal }, () => {
      isWorked = true

      return Promise.resolve(2)
    })

    await settle()
    cancel.abort()
    desk.resume()

    await expect(waiting).rejects.toMatchObject({ code: 'cancelled' })
    expect(isWorked).toBe(false)
  })

  it('a pause that lasts too long ends the waiting call with a question to the user', async () => {
    const { desk, fireAll } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.pause()

    const waiting = desk.run(call('a'), () => Promise.resolve(2))

    await settle()
    fireAll()

    await expect(waiting).rejects.toMatchObject({ code: 'paused' })
    expect(desk.pauses).toBe(1)
  })

  it('a call cancelled while it waits in the queue never works', async () => {
    const { desk } = setup()
    const first = held()
    const cancel = new AbortController()
    let isWorked = false
    const running = desk.run(call('a'), first.work)
    const queued = desk.run({ ...call('a'), signal: cancel.signal }, () => {
      isWorked = true

      return Promise.resolve(2)
    })

    await settle()
    cancel.abort()
    first.finish()

    await expect(running).resolves.toBe('done')
    await expect(queued).rejects.toMatchObject({ code: 'cancelled' })
    expect(isWorked).toBe(false)
  })

  it('stop wakes a call that waited on pause with the stop news', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.pause()

    const waiting = desk.run(call('a'), () => Promise.resolve(2))

    await settle()
    desk.stop()

    await expect(waiting).rejects.toMatchObject({ code: 'stopped' })
  })

  it('a question to the person keeps the capsule past the quiet minute until it is answered (ADR 0159)', async () => {
    const { desk, views, fireAll } = setup()
    const vpn = { kind: 'question', text: 'VPN', at: 1 } as const

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.asked('b', vpn)
    expect(desk.view()?.ask).toBeNull()

    desk.asked('a', vpn)
    fireAll()
    expect(desk.view()).toEqual({ state: 'ready', activity: null, ask: vpn })

    // Тот же вопрос в новом состоянии панели - не новость: капсула не перерисовывается.
    const seen = views.length

    desk.asked('a', { ...vpn, at: 2 })
    expect(views).toHaveLength(seen)

    desk.asked('a', null)
    expect(desk.view()?.ask).toBeNull()
    fireAll()
    expect(desk.view()).toBeNull()
  })

  it('a vault question of the holding call shows in the capsule while the call waits (ADR 0173)', async () => {
    const { desk } = setup()
    const secret = { text: 'CMA · password', remember: true, at: 1 }
    let release: () => void = () => undefined
    const working = desk.run(
      call('a'),
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )

    await settle()
    desk.secretAsked('b', secret)
    expect(desk.view()?.secret).toBeUndefined()

    desk.secretAsked('a', secret)
    expect(desk.view()).toMatchObject({ state: 'working', secret })

    desk.secretAsked('a', null)
    expect(desk.view()?.secret).toBeUndefined()

    desk.secretAsked('a', secret)
    desk.stop()
    release()
    await working.catch(() => undefined)
    await desk.run(call('b'), () => Promise.resolve(2))
    expect(desk.view()?.secret).toBeUndefined()
  })

  it('forgets the question when it lets the computer go', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.asked('a', { kind: 'plan', text: '', at: 1 })
    desk.stop()
    await desk.run(call('b'), () => Promise.resolve(2))

    expect(desk.view()?.ask).toBeNull()
  })

  it('hides the capsule as soon as its conversation stops working, but not under a running call', async () => {
    const { desk } = setup()
    const step = held()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.idle('b')
    expect(desk.view()).not.toBeNull()

    const running = desk.run(call('a'), step.work)

    await settle()
    desk.idle('a')
    expect(desk.view()).toMatchObject({ state: 'working' })

    step.finish()
    await expect(running).resolves.toBe('done')
    desk.idle('a')

    expect(desk.view()).toBeNull()
    await expect(desk.run(call('b'), () => Promise.resolve(2))).resolves.toBe(2)
  })

  it('counts every time it lets the computer go: a screenshot from before is not trusted', async () => {
    const { desk, fireAll } = setup()

    expect(desk.letGos).toBe(0)

    // Минута без вызовов.
    await desk.run(call('a'), () => Promise.resolve(1))
    fireAll()
    expect(desk.letGos).toBe(1)

    // Ход разговора кончился.
    await desk.run(call('a'), () => Promise.resolve(1))
    desk.idle('a')
    expect(desk.letGos).toBe(2)

    // Stop человека.
    await desk.run(call('a'), () => Promise.resolve(1))
    desk.stop()
    expect(desk.letGos).toBe(3)

    // Свободный компьютер отпускать нечего: счёт не растёт.
    desk.idle('a')
    desk.dispose()
    expect(desk.letGos).toBe(3)
  })

  it('lets the computer go when its conversation ends', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.endConversation('a')

    expect(desk.view()).toBeNull()
    await expect(desk.run(call('b'), () => Promise.resolve(2))).resolves.toBe(2)
  })
})
