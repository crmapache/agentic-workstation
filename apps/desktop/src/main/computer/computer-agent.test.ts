import { it, vi, expect, describe, beforeEach } from 'vitest'

import { ComputerAgent } from './computer-agent'
import { ComputerDesk } from './computer-desk'
import type { DeskClock } from './computer-desk.types'
import type { Display } from './computer-geometry'
import { ComputerHand } from './computer-hand'
import { parseChord, PLATFORM_KEYMAP } from './computer-keys'
import { HOLD_IDLE_MS, SCREEN_REST_MS } from './computer.constants'
import type * as Constants from './computer.constants'
import type { Point, InputDriver } from './computer.types'
import { FileGuard } from './file-guard'
import { FrontReturn } from './front-window'
import type { FrontWindow } from './front-window'
import type { KeyApp, KeyTarget } from './key-target'
import type { SceneWindow } from './screen-scene'
import type { SecretDecide } from './secret-typing'

vi.mock('electron', () => ({ shell: {}, desktopCapturer: {}, systemPreferences: {} }))

const DISPLAY: Display = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1,
  isMain: true,
}

/** Снимки - подделка: каждый считается, координаты снимка совпадают с точками экрана. */
const screen = vi.hoisted(() => ({
  shots: 0,
  /** Картинка экрана: на снимке модели и сейчас; пусто - сравнивать не с чем. */
  seen: { bitmap: Buffer.alloc(0), width: 0, height: 0 },
  now: { bitmap: Buffer.alloc(0), width: 0, height: 0 },
}))

vi.mock('./computer-screen', () => {
  const shoot = (display: Display) => {
    screen.shots += 1

    return {
      data: `shot-${screen.shots}`,
      mimeType: 'image/png',
      frame: { display, width: 1920, height: 1080 },
    }
  }

  return {
    listDisplays: () => [DISPLAY],
    orderedDisplays: () => [DISPLAY],
    shootDisplay: (display: Display) =>
      Promise.resolve({ shot: shoot(display), pixels: screen.seen }),
    // Приложение перерисовывается мгновенно: экран успокаивается с первого кадра.
    shootSettled: (display: Display, _plan: unknown, look: () => unknown) =>
      Promise.resolve({
        shot: shoot(display),
        pixels: screen.seen,
        look: look(),
        end: 'settled',
        hasChanged: true,
      }),
    grabFrame: () => Promise.resolve(screen.now),
    shootRegion: () => Promise.resolve({ data: 'zoom', mimeType: 'image/png' }),
  }
})

// Вперёд приложение выходит быстро: тест не ждёт полутора секунд.
vi.mock('./computer.constants', async (importOriginal) => ({
  ...(await importOriginal<typeof Constants>()),
  REFOCUS_MS: 60,
  REFOCUS_STEP_MS: 5,
  // Человек отпустил мышь: столько тишины хватает тесту.
  STILL_MS: 30,
}))

const MIRRORING: KeyApp = { pid: 50, id: 'com.apple.ScreenContinuity', name: 'iPhone Mirroring' }
const IDE: KeyApp = { pid: 60, id: 'io.github.crmapache.agenticworkstation', name: 'IDE' }

const window = (id: number, x: number, y: number): SceneWindow => ({
  id,
  isOrdinary: true,
  bounds: { x, y, width: 800, height: 600 },
})

/**
 * Машина: мышь и клавиатура пишут, что дошло до системы, и, как настоящие, сбрасывают счётчик
 * ввода; окна и время последнего ввода видит свидетель. Таймеры стола - по команде теста.
 */
const machine = () => {
  const presses: Point[] = []
  const keys: number[] = []
  const typed: string[] = []
  const activated: KeyApp[] = []
  let keyTarget: KeyTarget = { app: MIRRORING, field: 'hides' }
  /** Что делает система на просьбу вывести приложение вперёд; false - отказала. */
  let onActivate: (app: KeyApp) => boolean = () => true
  let at: Point = { x: 10, y: 10 }
  let lastInput = performance.now() - 60_000
  let scene: SceneWindow[] = [window(1, 0, 0), window(2, 1000, 0)]
  const input: InputDriver = {
    cursor: () => at,
    mouse: (motion, point) => {
      at = point
      lastInput = performance.now()
      if (motion === 'down') presses.push(point)
    },
    key: (code, isDown) => {
      lastInput = performance.now()
      if (isDown) keys.push(code)
    },
    text: (chunk, phase) => {
      lastInput = performance.now()
      if (phase !== 'up') typed.push(chunk)
    },
    typing: { chunk: 20, holdMs: 0, gapMs: 0 },
    scroll: () => undefined,
    heldFlags: () => 0,
    isButtonHeld: () => false,
  }
  const timers = new Map<number, { run: () => void; ms: number }>()
  let next = 0
  const clock: DeskClock = {
    setTimeout: (run, ms) => {
      next += 1
      timers.set(next, { run, ms })

      return next
    },
    clearTimeout: (timer) => timers.delete(timer as number),
  }
  const pass = (ms: number) =>
    [...timers.entries()].forEach(([id, timer]) => {
      if (timer.ms > ms) return

      timers.delete(id)
      timer.run()
    })
  const desk = new ComputerDesk(() => undefined, clock)
  const finished: string[] = []
  const hand = new ComputerHand(input, {
    random: () => 0.5,
    now: () => 0,
    sleep: () => Promise.resolve(),
  })
  /** Открыто ли у приложения впереди окно выбора файла. */
  const dialog = { isOpen: false }
  /** Окно впереди, когда ИИ берёт экран: своё (IDE), чужое или не узнать. */
  const front = { window: null as 'ide' | 'whatsapp' | 'notes' | null, returned: [] as string[] }
  const frontReturn = new FrontReturn((): FrontWindow | null => {
    const { window: name } = front

    return (
      name && {
        isOwn: name === 'ide',
        bringBack: () => front.returned.push(name) > 0,
        release: () => undefined,
      }
    )
  })

  frontReturn.ports = { isWanted: () => true, raiseIde: () => front.returned.push('ide') }

  const agent = new ComputerAgent({
    desk,
    hand,
    front: frontReturn,
    files: new FileGuard({
      panel: { hasFocus: () => dialog.isOpen, isAt: () => dialog.isOpen },
      hand,
      keys: PLATFORM_KEYMAP,
      hasGoToFolder: true,
      elementAt: undefined,
    }),
    access: () => ({ supported: true, needsPermissions: true, accessibility: true, screen: true }),
    passThrough: () => undefined,
    covers: () => false,
    hiddenFromShot: (shoot) => shoot(),
    witness: { scene: () => scene, idleMs: () => performance.now() - lastInput },
    keys: {
      target: () => keyTarget,
      activate: (app) => {
        activated.push(app)

        return onActivate(app)
      },
    },
    finished: (key) => finished.push(key),
  })

  return {
    agent,
    dialog,
    finished,
    front,
    desk,
    presses,
    keys,
    typed,
    activated,
    setKeyTarget: (next: KeyTarget) => {
      keyTarget = next
    },
    setOnActivate: (next: (app: KeyApp) => boolean) => {
      onActivate = next
    },
    /** Человек тронул мышь или клавиатуру, не сдвинув курсор. */
    touch: () => {
      lastInput = performance.now() + 60
    },
    setScene: (next: SceneWindow[]) => {
      scene = next
    },
    /** Минута без вызовов: стол отпускает компьютер. */
    idleMinute: () => pass(HOLD_IDLE_MS),
    /** Модель думает дольше, чем экран её ждёт (ADR 0253). */
    restScreen: () => pass(SCREEN_REST_MS),
  }
}

const call = {
  key: 'chat',
  label: 'project',
  owner: { provider: 'claude', projectPath: '/work/project' },
  step: { kind: 'intent', text: 'Clicking' },
  signal: undefined,
} as const
const CLICK = { button: 'left', count: 1, chord: null } as const

/** Серый кадр 480x480; dot - место, где на нём что-то другое. */
const picture = (dot?: Point) => {
  const bitmap = Buffer.alloc(480 * 480 * 4, 60)

  if (dot) bitmap.fill(220, (dot.y * 480 + dot.x) * 4, (dot.y * 480 + dot.x + 8) * 4)

  return { bitmap, width: 480, height: 480 }
}

const NOTHING_SEEN = { bitmap: Buffer.alloc(0), width: 0, height: 0 }

beforeEach(() => {
  screen.shots = 0
  screen.seen = NOTHING_SEEN
  screen.now = NOTHING_SEEN
})

describe('computer agent looks before it acts', () => {
  it('acts on a fresh screenshot and answers with the next one', async () => {
    const { agent, presses } = machine()

    await agent.screenshot(call, null, 0)

    const answer = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(answer.isRefusal).toBeUndefined()
    expect(presses).toEqual([{ x: 100, y: 100 }])
    expect(answer.picture.data).toBe('shot-2')

    // Свой клик сбросил счётчик ввода до снимка после него: следующее действие идёт.
    await agent.click(call, { x: 120, y: 100 }, CLICK)
    expect(presses).toHaveLength(2)
  })

  it('without a screenshot does nothing and shows the screen', async () => {
    const { agent, presses } = machine()

    const answer = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(presses).toEqual([])
    expect(answer).toMatchObject({ isRefusal: true, picture: { data: 'shot-1' } })
    expect(answer.text).toMatch(/^You have no screenshot of the screen yet\. Nothing was done/)
  })

  it('after a break, the first action only looks; the next one on that screenshot goes', async () => {
    const { agent, presses, idleMinute } = machine()

    await agent.screenshot(call, null, 0)
    idleMinute()

    const looked = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(presses).toEqual([])
    expect(looked.isRefusal).toBe(true)
    expect(looked.text).toMatch(/from before a break/)
    expect(looked.text).toMatch(/this screenshot shows the screen now/)

    await agent.click(call, { x: 100, y: 100 }, CLICK)
    expect(presses).toEqual([{ x: 100, y: 100 }])
  })

  // ADR 0253: экран отпущен на время мысли - не перерыв: снимок годится, пока человек не нажимал.
  it('a thought that gave the screen back costs no extra look, unless the user used it', async () => {
    const { agent, desk, presses, restScreen, touch } = machine()

    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    restScreen()
    expect(desk.view()).toBeNull()

    await agent.click(call, { x: 120, y: 100 }, CLICK)
    expect(presses).toHaveLength(2)

    restScreen()
    touch()

    const looked = await agent.click(call, { x: 140, y: 100 }, CLICK)

    expect(presses).toHaveLength(2)
    expect(looked.text).toMatch(/agreed to this work, so go on with it/)
  })

  it('after the last step the screen is free, and a second thought still acts on the same look', async () => {
    const { agent, desk, finished, presses } = machine()

    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    agent.done(call.key)
    expect(desk.view()).toBeNull()

    await agent.click(call, { x: 120, y: 100 }, CLICK)
    expect(presses).toHaveLength(2)

    // Возврат к чату - по-прежнему в конце работы, а не с последним шагом (ADR 0130).
    agent.done(call.key)
    expect(finished).toEqual([])
    agent.idle(call.key)
    expect(finished).toEqual([call.key])
  })

  it('after a pause, too', async () => {
    const { agent, desk, presses } = machine()

    await agent.screenshot(call, null, 0)
    desk.pause()
    desk.resume()

    const looked = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(presses).toEqual([])
    expect(looked.text).toMatch(/paused you/)
  })

  it('the user touched the mouse or keyboard after the screenshot', async () => {
    const { agent, presses, touch } = machine()

    await agent.screenshot(call, null, 0)
    touch()

    const looked = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(presses).toEqual([])
    expect(looked).toMatchObject({ isRefusal: true, picture: { data: 'shot-2' } })
    expect(looked.text).toMatch(/agreed to this work, so go on with it/)
  })

  it('a window opened over the point', async () => {
    const { agent, presses, setScene } = machine()

    await agent.screenshot(call, null, 0)
    setScene([window(3, 50, 50), window(1, 0, 0), window(2, 1000, 0)])

    const looked = await agent.click(call, { x: 100, y: 100 }, CLICK)

    expect(presses).toEqual([])
    expect(looked.text).toMatch(/windows where you aimed changed/)

    // Окно открылось в другом месте: клик туда, где всё как на снимке, идёт.
    setScene([window(3, 50, 50), window(1, 0, 0), window(2, 1000, 0), window(4, 1500, 700)])
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    expect(presses).toEqual([{ x: 100, y: 100 }])
  })

  it('keys do not go when another window came to the front', async () => {
    const { agent, keys, setScene } = machine()
    const escape = parseChord('escape', PLATFORM_KEYMAP)

    await agent.screenshot(call, null, 0)
    setScene([window(2, 1000, 0), window(1, 0, 0)])

    const looked = await agent.key(call, escape, 'escape', 1)

    expect(keys).toEqual([])
    expect(looked.text).toMatch(/the keys would go there/)

    await agent.key(call, escape, 'escape', 1)
    expect(keys).toEqual([escape.key])
  })

  it('zoom of a screenshot from before a break asks for a new one', async () => {
    const { agent, idleMinute } = machine()

    await agent.screenshot(call, null, 0)
    idleMinute()

    await expect(agent.zoom(call, [0, 0, 100, 100])).rejects.toMatchObject({
      code: 'no-shot',
      message: expect.stringMatching(/from before a break.*Take a new screenshot\.$/) as unknown,
    })
  })
})

describe('the end of the work brings the user back to the chat', () => {
  it('a conversation that used the computer returns once its work stops', async () => {
    const { agent, finished } = machine()

    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    agent.idle(call.key)
    // Следующий конец работы без компьютера - уже без возврата.
    agent.idle(call.key)

    expect(finished).toEqual([call.key])
  })

  it('also after a quiet minute let the computer go mid-work', async () => {
    const { agent, finished, idleMinute } = machine()

    await agent.screenshot(call, null, 0)
    idleMinute()
    expect(finished).toEqual([])

    agent.idle(call.key)
    expect(finished).toEqual([call.key])
  })

  it('a conversation that did not use the computer does not pull the window', () => {
    const { agent, finished } = machine()

    agent.idle(call.key)

    expect(finished).toEqual([])
  })

  it('the user touched the mouse or keyboard after the last step: they work themselves', async () => {
    const { agent, finished, touch } = machine()

    await agent.screenshot(call, null, 0)
    touch()
    agent.idle(call.key)

    expect(finished).toEqual([])
  })

  it('an ended conversation or process does not return', async () => {
    const { agent, finished } = machine()

    await agent.screenshot(call, null, 0)
    agent.release(call.key)
    agent.idle(call.key)

    expect(finished).toEqual([])
  })
})

// ADR 0322: человек уже разрешил работу - его мышь её задерживает, а не отменяет.
describe('the person and the AI share the screen', () => {
  it('waits while the person works, says so, and goes on from a fresh look', async () => {
    const { agent, desk, presses, touch } = machine()

    await agent.screenshot(call, null, 0)
    touch()

    const waits = vi.spyOn(desk, 'personActs')

    expect(await agent.click(call, { x: 100, y: 100 }, CLICK)).toMatchObject({ isRefusal: true })
    expect(waits.mock.calls.filter(([, isOn]) => isOn)).toEqual([[call.key, true]])
    expect(waits).toHaveBeenLastCalledWith(call.key, false)
    expect(desk.view()?.state).toBe('ready')

    expect((await agent.click(call, { x: 100, y: 100 }, CLICK)).isRefusal).toBeUndefined()
    expect(presses).toHaveLength(1)
  })

  it('the person worked elsewhere: a click goes where the picture is the same, keys do not', async () => {
    const { agent, presses, keys, touch } = machine()

    screen.seen = picture()
    screen.now = picture({ x: 400, y: 400 })
    await agent.screenshot(call, null, 0)
    touch()

    expect((await agent.click(call, { x: 100, y: 100 }, CLICK)).isRefusal).toBeUndefined()
    expect(presses).toHaveLength(1)

    // Рядом с точкой уже другое - модель смотрит заново.
    touch()
    expect(await agent.click(call, { x: 380, y: 380 }, CLICK)).toMatchObject({ isRefusal: true })
    expect(presses).toHaveLength(1)

    // Куда пойдут клавиши, по картинке не видно: человек мог перейти в другое поле.
    touch()
    expect(await agent.key(call, parseChord('a'), 'a', 1)).toMatchObject({ isRefusal: true })
    expect(keys).toEqual([])
  })

  it('brings back the app the person was in, with the last step, and leaves the chat alone', async () => {
    const { agent, front, finished } = machine()

    front.window = 'whatsapp'
    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    expect(front.returned).toEqual([])

    agent.done(call.key)
    expect(front.returned).toEqual(['whatsapp'])

    agent.idle(call.key)
    expect(front.returned).toEqual(['whatsapp'])
    expect(finished).toEqual([])
  })

  it('without a last step - at the end of the turn or of the process', async () => {
    for (const end of ['idle', 'release'] as const) {
      const { agent, front, finished } = machine()

      front.window = 'whatsapp'
      await agent.screenshot(call, null, 0)
      await agent.click(call, { x: 100, y: 100 }, CLICK)
      agent[end](call.key)

      expect(front.returned).toEqual(['whatsapp'])
      expect(finished).toEqual([])
    }
  })

  it('the person moved on to another window: that one comes back, and nothing if they work', async () => {
    const { agent, front, touch } = machine()

    front.window = 'whatsapp'
    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    front.window = 'notes'
    touch()
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    agent.done(call.key)
    expect(front.returned).toEqual(['notes'])

    await agent.click(call, { x: 100, y: 100 }, CLICK)
    touch()
    agent.done(call.key)
    expect(front.returned).toEqual(['notes'])
  })

  it('was in the IDE: it comes forward with the last step, its chat - at the end', async () => {
    const { agent, front, finished } = machine()

    front.window = 'ide'
    await agent.screenshot(call, null, 0)
    await agent.click(call, { x: 100, y: 100 }, CLICK)
    agent.done(call.key)
    expect(front.returned).toEqual(['ide'])

    agent.idle(call.key)
    expect(finished).toEqual([call.key])
  })
})

describe('a vault secret goes onto the screen', () => {
  /** Решение хранилища: значение, и спрашивали ли человека; ask - что «делал» человек, пока решал. */
  const vault = (asked: boolean, ask: () => void = () => undefined) => {
    const targets: KeyTarget[] = []
    const decide: SecretDecide = (target) => {
      targets.push(target)
      ask()

      return Promise.resolve({ value: 's3cret!', what: 'password of "CMA"', asked })
    }

    return { decide, targets }
  }

  it('types into a password field without a question and does not say how long it was', async () => {
    const { agent, typed, activated } = machine()
    const { decide, targets } = vault(false)

    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(targets).toEqual([{ app: MIRRORING, field: 'hides' }])
    expect(typed.join('')).toBe('s3cret!')
    expect(answer.text).toMatch(/^Typed the password of "CMA"\. Screenshot/)
    expect(answer.text).not.toMatch(/7|characters/)
    expect(activated).toEqual([])
  })

  it('never into the IDE itself, even when it is in front: refused before the person is asked', async () => {
    const { agent, typed, setKeyTarget } = machine()
    const { decide, targets } = vault(false)

    setKeyTarget({ app: { pid: process.pid, id: 'ide', name: 'IDE' }, field: 'unknown' })
    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(targets).toEqual([])
    expect(typed).toEqual([])
    expect(answer.isRefusal).toBe(true)
    expect(answer.text).toMatch(/Agentic Workstation itself/)
  })

  it('a screenshot gone stale is refused before the person is asked', async () => {
    const { agent, typed, touch } = machine()
    const { decide, targets } = vault(true)

    await agent.screenshot(call, null, 0)
    touch()

    const answer = await agent.typeSecret(call, decide, false)

    expect(answer.isRefusal).toBe(true)
    expect(targets).toEqual([])
    expect(typed).toEqual([])
  })

  it('clicks on the question are an answer, not work on the screen: the app comes back and gets the keys', async () => {
    const { agent, typed, activated, touch, setScene, setKeyTarget, setOnActivate } = machine()
    const before = [window(1, 0, 0), window(2, 1000, 0)]
    // Человек нажал карточку в окне IDE: IDE впереди, ввод после снимка.
    const { decide } = vault(true, () => {
      touch()
      setScene([window(9, 0, 0), ...before])
      setKeyTarget({ app: IDE, field: 'shows' })
    })

    setOnActivate(() => {
      setScene(before)
      setKeyTarget({ app: MIRRORING, field: 'hides' })

      return true
    })
    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(answer.isRefusal).toBeUndefined()
    expect(activated).toEqual([MIRRORING])
    expect(typed.join('')).toBe('s3cret!')
  })

  it('an answer in the capsule leaves the focus where it was: nothing to bring back', async () => {
    const { agent, typed, activated, touch } = machine()
    const { decide } = vault(true, touch)

    await agent.screenshot(call, null, 0)
    await agent.typeSecret(call, decide, true)

    expect(activated).toEqual([])
    expect(typed.join('')).toBe('s3cret!')
  })

  it('an app it could not name: the windows before the keys decide', async () => {
    const { agent, typed, setKeyTarget, setScene } = machine()
    const { decide } = vault(true)

    setKeyTarget({ app: null, field: 'unknown' })
    await agent.screenshot(call, null, 0)
    await agent.typeSecret(call, decide, false)
    expect(typed.join('')).toBe('s3cret!')

    // Тот же вопрос, но впереди уже другое окно - вернуть нечего, отказ.
    const moved = vault(true, () =>
      setScene([window(9, 0, 0), window(1, 0, 0), window(2, 1000, 0)]),
    )

    typed.length = 0
    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, moved.decide, false)

    expect(typed).toEqual([])
    expect(answer.text).toMatch(/the window you were typing in did not come back/)
  })

  it('the app does not come back: nothing goes blindly into the IDE', async () => {
    const { agent, typed, setScene, setKeyTarget, setOnActivate } = machine()
    const { decide } = vault(true, () => {
      setScene([window(9, 0, 0), window(1, 0, 0), window(2, 1000, 0)])
      setKeyTarget({ app: IDE, field: 'shows' })
    })

    setOnActivate(() => false)
    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(typed).toEqual([])
    expect(answer.isRefusal).toBe(true)
    expect(answer.text).toMatch(/iPhone Mirroring did not come back to the front/)
    expect(answer.text).toMatch(/this screenshot shows the screen now/)
  })

  it('the app is asked to the front but stays behind: refused once the wait is over', async () => {
    const { agent, typed, setKeyTarget } = machine()
    const { decide } = vault(true, () => setKeyTarget({ app: IDE, field: 'shows' }))

    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(typed).toEqual([])
    expect(answer.text).toMatch(/did not come back to the front/)
  })

  it('the user works after answering: refused', async () => {
    const { agent, typed, touch, setKeyTarget, setOnActivate } = machine()
    const { decide } = vault(true, () => setKeyTarget({ app: IDE, field: 'shows' }))

    setOnActivate(() => {
      touch()

      return true
    })
    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(typed).toEqual([])
    expect(answer.text).toMatch(/clicked, typed or scrolled after answering/)
  })

  it('the password field gave way to one the IDE cannot read: refused', async () => {
    const { agent, typed, setKeyTarget } = machine()
    const { decide } = vault(true, () => setKeyTarget({ app: MIRRORING, field: 'unknown' }))

    await agent.screenshot(call, null, 0)

    const answer = await agent.typeSecret(call, decide, false)

    expect(typed).toEqual([])
    expect(answer.text).toMatch(/no longer hides what is typed/)
  })

  it('a vault refusal types nothing and reaches the model as it is', async () => {
    const { agent, typed } = machine()

    await agent.screenshot(call, null, 0)

    await expect(
      agent.typeSecret(
        call,
        () => Promise.reject(new Error('The person did not allow it.')),
        false,
      ),
    ).rejects.toThrow('did not allow')
    expect(typed).toEqual([])
  })
})
