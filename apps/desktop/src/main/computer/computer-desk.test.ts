import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { ComputerDesk } from './computer-desk'
import type { DeskCall, DeskView, DeskClock } from './computer-desk.types'
import { ASK_GUARD_MS, HOLD_IDLE_MS, SCREEN_REST_MS } from './computer.constants'

/** Таймеры, которые срабатывают только по команде теста: все сроки не длиннее названного. */
const manualClock = () => {
  const timers = new Map<number, { run: () => void; ms: number }>()
  let next = 0
  const clock: DeskClock = {
    setTimeout: (run, ms) => {
      next += 1
      timers.set(next, { run, ms })

      return next
    },
    clearTimeout: (timer) => {
      timers.delete(timer as number)
    },
  }

  const pass = (ms: number) => {
    for (const [id, timer] of [...timers]) {
      if (timer.ms > ms || !timers.delete(id)) continue

      timer.run()
    }
  }

  return { clock, pass, fireAll: () => pass(Infinity) }
}

const setup = (keepsScreen?: (key: string) => boolean) => {
  const views: (DeskView | null)[] = []
  const { clock, pass, fireAll } = manualClock()
  const desk = new ComputerDesk((view) => views.push(view), clock, keepsScreen)

  return {
    desk,
    views,
    fireAll,
    /** Модель думает дольше, чем экран её ждёт (ADR 0253). */
    rest: () => pass(SCREEN_REST_MS),
    idleMinute: () => pass(HOLD_IDLE_MS),
  }
}

/** Дать очереди стола дойти до работы. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const CLICK = { kind: 'intent', text: 'Opening the menu' } as const

const call = (key: string): DeskCall => ({
  key,
  label: `project ${key}`,
  owner: { provider: 'claude', projectPath: `/work/${key}` },
  step: CLICK,
  signal: undefined,
})

/** Снимок или его область: мышь не нужна. */
const look = (key: string): DeskCall => ({ ...call(key), looks: true })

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

    // Ответили: экран свободен, пока модель не действует (ADR 0253), а компьютер ещё за ней.
    desk.asked('a', null)
    expect(desk.view()).toBeNull()
    expect(desk.holding).toBe('a')
    fireAll()
    expect(desk.holding).toBeNull()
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

// ADR 0253: экран берёт действие, отпускает мысль, другое дело и последний шаг.
describe('the screen of the person', () => {
  it('is not taken by a look: the capsule comes with the first action', async () => {
    const { desk, views } = setup()

    await desk.run(look('a'), () => Promise.resolve(1))

    expect(views.every((view) => view === null)).toBe(true)
    expect(desk.isActing).toBe(false)

    const step = held()
    const running = desk.run(call('a'), step.work)

    await settle()
    expect(desk.view()).toEqual({ state: 'working', activity: CLICK, ask: null })
    expect(desk.isActing).toBe(true)

    step.finish()
    await running
  })

  it('stays taken by a look in the middle of the work, longer than a thought', async () => {
    const { desk, rest } = setup()
    const step = held()

    await desk.run(call('a'), () => Promise.resolve(1))

    const looking = desk.run(look('a'), step.work)

    await settle()
    rest()
    expect(desk.view()?.state).toBe('working')

    step.finish()
    await looking
    expect(desk.view()?.state).toBe('ready')
  })

  it('goes back to the person while the model thinks, but the computer stays with the chat', async () => {
    const { desk, rest, idleMinute } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    rest()

    expect(desk.view()).toBeNull()
    expect(desk.isActing).toBe(false)
    // Чужой разговор посреди работы не влезает, а снимок модели ещё правда: перерыва не было.
    expect(desk.holding).toBe('a')
    expect(desk.letGos).toBe(0)
    await expect(desk.run(call('b'), () => Promise.resolve(2))).rejects.toMatchObject({
      code: 'busy',
    })

    await desk.run(call('a'), () => Promise.resolve(3))
    expect(desk.view()?.state).toBe('ready')

    idleMinute()
    expect(desk.holding).toBeNull()
    expect(desk.letGos).toBe(1)
  })

  it('goes back after a call that was cancelled before it began', async () => {
    const { desk, rest } = setup()
    const cancel = new AbortController()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.holdFor('a')

    const waiting = desk.run({ ...call('a'), signal: cancel.signal }, () => Promise.resolve(2))

    await settle()
    cancel.abort()
    await expect(waiting).rejects.toMatchObject({ code: 'cancelled' })
    desk.holdFor(null)
    rest()

    expect(desk.view()).toBeNull()
  })

  it('never goes back under a running action', async () => {
    const { desk, rest } = setup()
    const step = held()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.pause()

    const running = desk.run(call('a'), step.work)

    await settle()
    desk.resume()
    await settle()
    rest()
    expect(desk.view()?.state).toBe('working')

    step.finish()
    await running
  })

  it('goes back at once when the model turns to other work', async () => {
    const { desk } = setup()
    const later = () => Date.now() + 1

    await desk.run(call('a'), () => Promise.resolve(1))

    // Чужой разговор и работа, начатая ещё до этого шага (команда в фоне), экран не отпускают.
    desk.stepped('b', { isOnScreen: false, startedAt: later() })
    desk.stepped('a', { isOnScreen: false, startedAt: 1 })
    expect(desk.view()).not.toBeNull()

    desk.stepped('a', { isOnScreen: false, startedAt: later() })
    expect(desk.view()).toBeNull()
    expect(desk.holding).toBe('a')
  })

  it('waits for the next call the model is already writing', async () => {
    const { desk, rest } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.stepped('a', { isOnScreen: true, startedAt: Date.now() + 1 })
    expect(desk.view()?.state).toBe('ready')

    rest()
    expect(desk.view()).toBeNull()

    // Свободный экран запись вызова не берёт: его возьмёт само действие.
    desk.stepped('a', { isOnScreen: true, startedAt: Date.now() + 1 })
    expect(desk.view()).toBeNull()
  })

  it('goes back at once after the last step, and another chat may take the computer', async () => {
    const { desk } = setup()

    await desk.run(call('a'), () => Promise.resolve(1))
    desk.done('b')
    expect(desk.view()).not.toBeNull()

    desk.done('a')
    expect(desk.view()).toBeNull()

    // Передумала - берёт снова, и снимок её ещё годится.
    await desk.run(call('a'), () => Promise.resolve(2))
    expect(desk.view()).not.toBeNull()
    expect(desk.letGos).toBe(0)

    desk.done('a')
    await expect(desk.run(call('b'), () => Promise.resolve(3))).resolves.toBe(3)
    // После чужой работы старый снимок уже не правда об экране.
    expect(desk.letGos).toBe(1)
    expect(desk.owner).toEqual({ provider: 'claude', projectPath: '/work/b' })
  })

  it('a chat that only looked does not make another one wait', async () => {
    const { desk } = setup()

    await desk.run(look('a'), () => Promise.resolve(1))

    await expect(desk.run(call('b'), () => Promise.resolve(2))).resolves.toBe(2)
    expect(desk.holding).toBe('b')
  })

  it('shows the question of a chat that had let the screen go, with the mouse left to the person', async () => {
    const { desk, rest } = setup()
    const vpn = { kind: 'question', text: 'VPN', at: 1 } as const

    await desk.run(call('a'), () => Promise.resolve(1))
    rest()
    desk.asked('a', vpn)

    expect(desk.view()).toEqual({ state: 'ready', activity: null, ask: vpn })
    expect(desk.isActing).toBe(false)

    desk.asked('a', null)
    expect(desk.view()).toBeNull()
  })

  it('a chat that only looked asks in the chat, not over the screen', async () => {
    const { desk } = setup()

    await desk.run(look('a'), () => Promise.resolve(1))
    desk.asked('a', { kind: 'question', text: 'VPN', at: 1 })

    expect(desk.view()).toBeNull()
  })

  it('stays taken between the steps of a showing (ADR 0134)', async () => {
    const { desk, rest, idleMinute } = setup((key) => key === 'a')

    await desk.run(call('a'), () => Promise.resolve(1))
    rest()
    desk.stepped('a', { isOnScreen: false, startedAt: Date.now() + 1 })
    expect(desk.isActing).toBe(true)

    idleMinute()
    expect(desk.isActing).toBe(false)
  })
})

// ADR 0322: первое действие ждёт, пока человек даст экран.
describe('the desk asks for the screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000 })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const asking = () => {
    const desk = new ComputerDesk(() => undefined, undefined, undefined, {
      isNeeded: () => true,
      // Человек всё время за мышью: сам отсчёт не начнёт.
      quietMs: () => 0,
      isWatching: () => Promise.resolve(false),
      isHovered: () => false,
      asked: () => undefined,
    })
    const done: string[] = []
    const act = (key: string, name: string) =>
      desk
        .run(call(key), (_signal, _pausedMs, isJustAllowed) => {
          done.push(isJustAllowed ? `${name}, just allowed` : name)

          return Promise.resolve(1)
        })
        .catch((error: Error) => done.push(error.message.slice(0, 21)))

    return { desk, done, act }
  }

  const answered = async (desk: ComputerDesk, isAllowed: boolean) => {
    await vi.advanceTimersByTimeAsync(ASK_GUARD_MS)
    desk.answerPermit(isAllowed)
    await vi.advanceTimersByTimeAsync(0)
  }

  it('nothing is done before Start, and the mouse stays with the person', async () => {
    const { desk, done, act } = asking()

    await desk.run(look('a'), () => Promise.resolve(1))
    expect(desk.view()).toBeNull()

    void act('a', 'click')
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toEqual([])
    expect(desk.view()).toMatchObject({ permit: { step: CLICK }, activity: null })
    expect(desk.isActing).toBe(false)

    await answered(desk, true)
    expect(done).toEqual(['click, just allowed'])
    expect(desk.isActing).toBe(true)

    await act('a', 'type')
    expect(done).toEqual(['click, just allowed', 'type'])

    // Ход кончился - следующая задача спросит заново.
    desk.idle('a')
    void act('a', 'again')
    await vi.advanceTimersByTimeAsync(0)
    expect(desk.view()).toMatchObject({ permit: { step: CLICK } })
  })

  it('Not now frees the computer: the capsule goes, another chat may ask', async () => {
    const { desk, done, act } = asking()

    void act('a', 'click')
    await vi.advanceTimersByTimeAsync(0)
    await act('b', 'other')
    expect(done).toEqual(['Another conversation '])

    await answered(desk, false)
    expect(done[1]).toBe('The user said not now')
    expect(desk.view()).toBeNull()
    expect(desk.holding).toBeNull()

    void act('b', 'other')
    await vi.advanceTimersByTimeAsync(0)
    expect(desk.holding).toBe('b')
    expect(desk.view()).toMatchObject({ permit: { step: CLICK } })
  })

  it('a turn cut short in the middle of an action does not leave the screen given', async () => {
    const { desk, act } = asking()
    const running = held()

    void act('a', 'click')
    await answered(desk, true)
    void desk.run(call('a'), running.work)
    await vi.advanceTimersByTimeAsync(0)
    // Ход прервали, а вызов ещё не успел оборваться.
    desk.idle('a')
    running.finish()
    await vi.advanceTimersByTimeAsync(0)

    void act('a', 'next task')
    await vi.advanceTimersByTimeAsync(0)
    expect(desk.view()).toMatchObject({ permit: { step: CLICK } })
  })

  it('the end of the chat takes its question away', async () => {
    const { desk, act } = asking()

    void act('a', 'click')
    await vi.advanceTimersByTimeAsync(0)
    desk.endConversation('a')
    await vi.advanceTimersByTimeAsync(0)

    expect(desk.view()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('says that it waits while the person has the mouse', async () => {
    const { desk, act } = asking()

    void act('a', 'click')
    await answered(desk, true)
    desk.personActs('b', true)
    expect(desk.view()?.state).toBe('ready')

    desk.personActs('a', true)
    expect(desk.view()).toMatchObject({ state: 'held', activity: null })
    expect(desk.isActing).toBe(false)

    desk.personActs('a', false)
    expect(desk.isActing).toBe(true)
  })
})
