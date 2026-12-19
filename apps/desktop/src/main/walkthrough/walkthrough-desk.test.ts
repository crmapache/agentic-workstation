import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { VoiceCallView } from '@shared/voice'
import type { MarkPoint, WalkthroughPanelView } from '@shared/walkthrough'

import type { Aim } from '../computer/computer-agent.types'
import { ComputerError } from '../computer/computer-error'
import type { Glance } from '../computer/computer-seen'
import type { Scene } from '../computer/screen-scene'
import type { ShowCue } from '../voice/call/call-show'
import { SPEECH_WAIT_MAX_MS } from './walkthrough-call'
import type { WalkthroughCall } from './walkthrough-call'
import { NOT_RUNNING, USER_QUIET_MS, WalkthroughDesk } from './walkthrough-desk'
import type { WalkthroughPorts } from './walkthrough-desk'
import { ASK_SILENCE_MS, CRITICAL_SILENCE_MS } from './walkthrough-listen'
import { ENDED_SHOWN_MS, WalkthroughRemote } from './walkthrough-remote'
import type { StageDrawing } from './walkthrough-stage'
import { WalkthroughStage, FRESH_MARKS_HOLD_MS } from './walkthrough-stage'

const DISPLAY = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1000, height: 800 },
  scaleFactor: 2,
  isMain: true,
}

const WINDOW: Scene = [
  { id: 7, isOrdinary: true, bounds: { x: 0, y: 0, width: 1000, height: 800 } },
]

const CORNERS: [MarkPoint, MarkPoint] = [
  { x: 10, y: 10 },
  { x: 60, y: 30 },
]

/** Дать отработать цепочке обещаний очереди показа. */
const settle = async () => {
  for (let step = 0; step < 20; step += 1) await Promise.resolve()
}

/** Обещание, которое тест сбывает сам. */
const deferred = () => {
  let resolve: (spoken: boolean) => void = () => undefined
  const promise = new Promise<boolean>((settle) => {
    resolve = settle
  })

  return { promise, resolve }
}

/**
 * Голос звонка: «прозвучало» по команде теста. Обёртка звонка - новая на каждый запрос, как у
 * живого моста (walkthroughCallOf): показ узнаёт звонок по id, а не по объекту.
 */
const voice = () => {
  const turns: Array<(spoken: boolean) => void> = []
  const said: Array<{ text: string; done: (spoken: boolean) => void }> = []
  const cues: ShowCue[] = []
  const listening: boolean[] = []
  const showing: boolean[] = []
  const hangUp = vi.fn()
  let hearing = false
  let paused = false
  let muted = false
  let resumed: Array<() => void> = []
  const call = (): WalkthroughCall => ({
    id: 'call1',
    speechSoFar: () => {
      const turn = deferred()

      turns.push(turn.resolve)

      return Promise.resolve({ spoken: turn.promise })
    },
    say: (text) => {
      const phrase = deferred()

      said.push({ text, done: phrase.resolve })

      return { spoken: phrase.promise }
    },
    cue: (cue) => {
      cues.push(cue)

      return { spoken: Promise.resolve(true) }
    },
    listen: (on) => listening.push(on),
    hearing: () => hearing,
    deaf: () => paused || muted,
    paused: () => paused,
    live: () =>
      paused ? new Promise<void>((resolve) => resumed.push(resolve)) : Promise.resolve(),
    showing: (on) => showing.push(on),
    hangUp,
  })

  return {
    call,
    hangUp,
    showing,
    said,
    cues,
    listening,
    /** Прозвучали слова модели до вызова (или оборваны). */
    hear: (spoken = true) => turns.shift()?.(spoken),
    /** Прозвучала фраза инструмента (или оборвана). */
    speak: (spoken = true) => said.shift()?.done(spoken),
    setHearing: (on: boolean) => {
      hearing = on
    },
    /** Пауза звонка (ADR 0150): снятие будит всех, кто ждал продолжения. */
    pause: (on: boolean) => {
      paused = on

      if (on) return

      const waiting = resumed

      resumed = []
      waiting.forEach((resolve) => resolve())
    },
    mute: (on: boolean) => {
      muted = on
    },
  }
}

/** Звонок глазами пульта: что он делает сейчас. */
const CALL_VIEW = {
  conversationId: 'c1',
  state: 'listening',
  tool: null,
  muted: false,
} as VoiceCallView

/**
 * Звонок с экраном в разговоре c1. showing - показ уже идёт (по умолчанию: большинству проверок
 * нужен он); false - звонок только начался, показа ещё нет (ADR 0140).
 */
const harness = (
  options: {
    aim?: Aim
    showing?: boolean
    away?: boolean
    sample?: WalkthroughPorts['sample']
  } = {},
) => {
  const line = voice()
  let scene = (): Scene => WINDOW
  let inputAt: number | null = 0
  let quiet: number | null = 10_000
  let touched = false
  const frames: Array<(StageDrawing & { pen: string | null }) | null> = []
  const panels: Array<WalkthroughPanelView | null> = []
  const handOver = vi.fn()
  const backToChat = vi.fn()
  const glance = (): Glance => ({ inputAt, scene: scene() })
  const timer = (run: () => void, ms: number) => {
    const handle = setTimeout(run, ms)

    return () => clearTimeout(handle)
  }
  const remote = new WalkthroughRemote({
    panel: { show: (_display, view) => panels.push(view), hide: () => panels.push(null) },
    displayAtCursor: () => DISPLAY,
    timer,
  })
  const stage = new WalkthroughStage({
    windows: {
      marks: {
        show: (_area, draw, pen) => frames.push({ ...draw({ x: 0, y: 0 }), pen }),
        hide: () => frames.push(null),
      },
      panel: remote,
    },
    glance,
    displayAtCursor: () => DISPLAY,
    timer,
    now: () => Date.now(),
  })
  const desk = new WalkthroughDesk({
    computer: {
      aim: () =>
        options.aim ?? {
          display: DISPLAY,
          toScreen: (pixel) => ({ x: pixel.x * 2, y: pixel.y * 2 }),
        },
      glance,
      quietMs: () => quiet,
      touched: () => touched,
      handOver,
    },
    stage,
    remote,
    timer,
    now: () => Date.now(),
    isAway: () => options.away ?? false,
    sample: options.sample,
  })

  desk.call = (id) => (id === 'c1' ? line.call() : null)
  desk.backToChat = backToChat
  desk.started('c1')
  desk.viewed(CALL_VIEW)
  if (options.showing !== false) desk.beginShow('c1')

  return {
    desk,
    line,
    frames,
    panels,
    handOver,
    backToChat,
    lit: () => frames.at(-1)?.lit ?? [],
    setScene: (next: () => Scene) => {
      scene = next
    },
    touch: (at: number, quietMs: number) => {
      inputAt = at
      quiet = quietMs
      touched = true
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('WalkthroughDesk: highlights', () => {
  it('refuses to highlight when no walkthrough runs in the chat', async () => {
    const h = harness()

    await expect(h.desk.highlight('other', CORNERS, 'Here', false)).resolves.toEqual({
      refusal: NOT_RUNNING,
      look: false,
    })
  })

  it('asks for a fresh screenshot when the latest one is no longer the screen', async () => {
    const h = harness({ aim: { refusal: 'The user paused you after your latest screenshot.' } })

    await expect(h.desk.highlight('c1', CORNERS, 'Here', false)).resolves.toEqual({
      refusal: 'The user paused you after your latest screenshot.',
      look: true,
    })
  })

  // ADR 0246: рамку модели IDE подгоняет к тому, что на экране, - здесь слово на белом.
  it('fits the box to what is on the screen under it', async () => {
    const bitmap = Buffer.alloc(195 * 92 * 4, 255)

    for (let y = 30; y <= 44; y += 1) bitmap.fill(40, (y * 195 + 40) * 4, (y * 195 + 81) * 4)

    const sample = vi.fn(() =>
      Promise.resolve({
        frame: { bitmap, width: 195, height: 92 },
        origin: { x: 0, y: 0 },
        scale: 1,
      }),
    )
    const h = harness({ sample })

    await h.desk.highlight('c1', CORNERS, 'This is the word', false)
    h.line.hear()
    await settle()

    expect(sample).toHaveBeenCalledWith(DISPLAY, { x: 0, y: 0, width: 195, height: 92 })
    expect(h.lit()).toEqual([{ slot: 0, box: { x: 39, y: 29, width: 43, height: 17 }, pad: 10 }])
  })

  // ADR 0135: фраза о подсветке встаёт в голос сразу, а сама подсветка - когда прозвучали слова до
  // неё, и держится, пока звучит её фраза.
  it('lights the box after the words before it and keeps it while its say is spoken', async () => {
    const h = harness()
    const outcome = await h.desk.highlight('c1', CORNERS, 'This is the menu', false)

    expect(outcome).toHaveProperty('note')
    expect(h.line.said.map((phrase) => phrase.text)).toEqual(['This is the menu'])
    expect(h.lit()).toEqual([])

    await h.desk.highlight('c1', [CORNERS[1], { x: 90, y: 90 }], 'And this is search', false)
    h.line.hear()
    await settle()

    expect(h.lit()).toEqual([{ slot: 0, box: { x: 20, y: 20, width: 100, height: 40 }, pad: 10 }])

    // Вторая ждёт, пока прозвучит фраза первой.
    h.line.hear()
    await settle()
    expect(h.lit()).toHaveLength(1)
    expect(h.lit()[0]?.box.x).toBe(20)

    h.line.speak()
    await settle()
    expect(h.lit()).toEqual([{ slot: 0, box: { x: 120, y: 60, width: 60, height: 120 }, pad: 10 }])
  })

  it('does not wait for a stuck voice forever', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'Here', false)
    await vi.advanceTimersByTimeAsync(SPEECH_WAIT_MAX_MS)

    expect(h.lit()).toHaveLength(1)
  })

  it('drops the queued highlights once the person talks over one of them', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    await h.desk.highlight('c1', CORNERS, 'Two', false)
    h.line.hear()
    await settle()
    h.line.speak(false)
    h.line.hear()
    await settle()

    expect(h.lit()).toHaveLength(1)
    h.line.speak()
    await settle()
    // Вторая стояла в очереди до того, как человек перебил: её не рисуют.
    expect(h.frames.filter(Boolean)).toHaveLength(1)
  })

  it('keeps several highlights when asked, each in its own slot', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.line.hear()
    await settle()
    h.line.speak()
    await h.desk.highlight('c1', [CORNERS[1], { x: 90, y: 90 }], 'Two', true)
    h.line.hear()
    await settle()

    expect(h.lit().map((lit) => lit.slot)).toEqual([0, 1])
  })

  it('skips a highlight when the window under it changed before it was due and tells the model', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.setScene(() => [{ ...WINDOW[0]!, id: 8 }])
    h.line.hear()
    await settle()

    expect(h.lit()).toEqual([])

    const next = await h.desk.highlight('c1', CORNERS, 'Two', false)

    expect(next).toMatchObject({ note: expect.stringContaining('was not shown') as string })
  })

  it('clears the highlight when the window under it moves', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.line.hear()
    await settle()
    h.setScene(() => [{ ...WINDOW[0]!, bounds: { x: 100, y: 0, width: 900, height: 800 } }])
    await vi.advanceTimersByTimeAsync(500)

    expect(h.frames.at(-1)).toBeNull()
  })
})

describe('WalkthroughDesk: actions', () => {
  it('lets a Computer Use action wait for its words, then clears the highlight', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.line.hear()
    await settle()
    h.line.speak()

    const acting = h.desk.beforeAct('c1', new AbortController().signal)

    await settle()
    h.line.hear()
    await acting

    expect(h.frames.at(-1)).toBeNull()
  })

  it('stops a Computer Use action the person talked over', async () => {
    const h = harness()
    const acting = h.desk.beforeAct('c1', new AbortController().signal)

    await settle()
    h.line.hear(false)

    await expect(acting).rejects.toBeInstanceOf(ComputerError)
  })

  it('lets actions of chats without a walkthrough go at once', async () => {
    const h = harness()

    await expect(h.desk.beforeAct('other', new AbortController().signal)).resolves.toBeUndefined()
  })

  // ADR 0135: человек взял инструмент или мышь - он забрал управление на время, ИИ ждёт.
  it('waits while the person holds a pen, and goes on once it is put down', async () => {
    const h = harness()

    h.desk.pick('marker')

    let isDone = false
    const acting = h.desk.beforeAct('c1', new AbortController().signal).then(() => {
      isDone = true
    })

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(5000)
    expect(isDone).toBe(false)

    h.desk.pick(null)
    await vi.advanceTimersByTimeAsync(300)
    await acting
    expect(isDone).toBe(true)
  })

  it('waits a little for the words about marks the person just drew', async () => {
    const h = harness()

    h.desk.pick('marker')
    h.desk.stroke('marker', [
      { x: 10, y: 100 },
      { x: 200, y: 100 },
    ])
    h.desk.pick(null)

    let isDone = false
    const acting = h.desk.beforeAct('c1', new AbortController().signal).then(() => {
      isDone = true
    })

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(FRESH_MARKS_HOLD_MS - 1000)
    expect(isDone).toBe(false)

    await vi.advanceTimersByTimeAsync(1500)
    await acting
    expect(isDone).toBe(true)
  })

  // Окно на слова считается от последней пометки, а не от начала ожидания действия.
  it('counts the wait for words from the last mark, not from the start of the action', async () => {
    const h = harness()
    let isDone = false

    h.touch(Date.now(), 100)

    const acting = h.desk.beforeAct('c1', new AbortController().signal).then(() => {
      isDone = true
    })

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(1000)
    h.desk.pick('marker')
    h.touch(0, 10_000)
    await vi.advanceTimersByTimeAsync(16_000)
    h.desk.stroke('marker', [
      { x: 10, y: 10 },
      { x: 90, y: 60 },
    ])
    h.desk.pick(null)
    await vi.advanceTimersByTimeAsync(FRESH_MARKS_HOLD_MS - 2000)
    expect(isDone).toBe(false)

    await vi.advanceTimersByTimeAsync(2500)
    await acting
    expect(isDone).toBe(true)
  })

  // Человек показал и сказал, пока действие ждало: модель должна сначала посмотреть пометки.
  it('refuses an action once when the person drew and spoke while it waited, and keeps the marks', async () => {
    const h = harness()

    h.desk.pick('marker')

    const acting = h.desk.beforeAct('c1', new AbortController().signal)
    const refused = expect(acting).rejects.toThrow('Call user_marks')

    await settle()
    h.line.hear()
    h.desk.stroke('marker', [
      { x: 10, y: 10 },
      { x: 90, y: 60 },
    ])
    expect(h.desk.drawn('c1')).toBe(1)
    await vi.advanceTimersByTimeAsync(300)

    await refused
    expect(h.frames.at(-1)?.strokes).toHaveLength(1)
    expect(h.desk.userMarks('c1')?.strokes).toMatchObject([{ told: true, seen: true }])

    const next = h.desk.beforeAct('c1', new AbortController().signal)

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(300)
    await next
    expect(h.frames.at(-1)).toBeNull()
  })

  it('puts a forgotten pen down before it acts: the marks window would catch its click', async () => {
    const h = harness()

    h.desk.pick('marker')

    const acting = h.desk.beforeAct('c1', new AbortController().signal)

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(3 * 60_000 + 1000)
    await acting

    expect(h.desk.panelView().tools?.pen).toBeNull()
  })

  it('waits while the person moves the mouse after its screenshot', async () => {
    const h = harness()

    h.touch(Date.now(), 100)

    let isDone = false
    const acting = h.desk.beforeAct('c1', new AbortController().signal).then(() => {
      isDone = true
    })

    await settle()
    h.line.hear()
    await vi.advanceTimersByTimeAsync(1000)
    expect(isDone).toBe(false)

    h.touch(Date.now(), USER_QUIET_MS)
    await vi.advanceTimersByTimeAsync(300)
    await acting
    expect(isDone).toBe(true)
  })
})

describe('WalkthroughDesk: waiting for the person', () => {
  it('gives the mouse to the person and returns what they said while it waited', async () => {
    const h = harness()
    const waiting = h.desk.waitForUser('c1', 60_000)

    await settle()
    h.line.hear()
    await settle()

    expect(h.handOver).toHaveBeenCalledWith('c1')
    expect(h.line.listening).toEqual([true])
    expect(h.desk.intercept('c1', 'Готово')).toBe(true)
    await expect(waiting).resolves.toContain('The user said: "Готово"')
    expect(h.line.listening).toEqual([true, false])
    expect(h.desk.intercept('c1', 'Ещё')).toBe(false)
  })

  it('asks out loud and returns the answer', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'Is it clear?', critical: false })

    await settle()
    expect(h.line.said.map((phrase) => phrase.text)).toEqual(['Is it clear?'])
    h.line.speak()
    await settle()

    expect(h.desk.intercept('c1', 'Да')).toBe(true)
    await expect(asking).resolves.toBe('The user answered: "Да".')
  })

  // ADR 0135: молчание на обычный вопрос - согласие, звонок говорит, что идёт дальше.
  it('takes silence for a yes on a plain question', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'Is it clear?', critical: false })

    await settle()
    h.line.speak()
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS)

    await expect(asking).resolves.toContain('take the silence as a yes')
    expect(h.line.cues).toEqual([{ kind: 'goOn' }])
    expect(h.line.hangUp).not.toHaveBeenCalled()
  })

  it('does not take drawing an answer for silence', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'What is unclear?', critical: false })

    await settle()
    h.line.speak()
    await vi.advanceTimersByTimeAsync(2000)
    h.desk.pick('marker')
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS * 2)
    expect(h.line.cues).toEqual([])

    h.desk.stroke('marker', [
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ])
    h.desk.intercept('c1', 'Вот это')
    await expect(asking).resolves.toContain('call user_marks')
  })

  it('does not count silence while the person is speaking', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'Is it clear?', critical: false })

    await settle()
    h.line.speak()
    h.line.setHearing(true)
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS * 2)
    expect(h.line.cues).toEqual([])

    h.desk.intercept('c1', 'Подожди, а это что')
    await expect(asking).resolves.toContain('Подожди')
  })

  // ADR 0135, 0140: важный вопрос - повтор, а потом конец показа и возврат к чату; звонок идёт дальше.
  it('asks a critical question twice and ends the showing, not the call, when the person stays silent', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'Send it?', critical: true })

    await settle()
    h.line.speak()
    await vi.advanceTimersByTimeAsync(CRITICAL_SILENCE_MS)
    expect(h.line.cues).toEqual([{ kind: 'askAgain', question: 'Send it?' }])

    await vi.advanceTimersByTimeAsync(CRITICAL_SILENCE_MS)

    await expect(asking).resolves.toContain('Do not do this step')
    expect(h.line.cues.at(-1)).toEqual({ kind: 'giveUp' })
    expect(h.line.hangUp).not.toHaveBeenCalled()
    expect(h.line.showing.at(-1)).toBe(false)
    expect(h.panels.at(-1)).toBeNull()
    expect(h.backToChat).toHaveBeenCalledWith('c1')
  })

  it('tells the model to look at the marks the person drew with the answer, and puts the pen down', async () => {
    const h = harness()

    h.desk.pick('marker')
    h.desk.stroke('marker', [
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ])

    const asking = h.desk.ask('c1', { text: 'Which one?', critical: false })

    await settle()
    h.line.speak()
    await settle()
    h.desk.intercept('c1', 'Вот эту')

    await expect(asking).resolves.toContain('call user_marks')
    expect(h.desk.panelView().tools).toEqual({ pen: null, hasStrokes: true })
    expect(h.desk.userMarks('c1')?.strokes).toMatchObject([{ pen: 'marker', told: true }])
  })
})

describe('WalkthroughDesk: the call pause (ADR 0150)', () => {
  it('holds a highlight whose words were heard until the call goes on', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'This is the menu', false)
    h.line.pause(true)
    h.line.hear()
    await settle()
    expect(h.lit()).toEqual([])

    h.line.pause(false)
    await settle()
    expect(h.lit()).toHaveLength(1)
  })

  it('does not let the stuck-voice limit run out while the call is paused', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.line.pause(true)
    await vi.advanceTimersByTimeAsync(SPEECH_WAIT_MAX_MS * 2)
    h.line.pause(false)
    await settle()
    expect(h.lit()).toEqual([])

    h.line.hear()
    await settle()
    expect(h.lit()).toHaveLength(1)
  })

  it('does not count a pause inside the voice limit either', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    await vi.advanceTimersByTimeAsync(5000)
    h.line.pause(true)
    await vi.advanceTimersByTimeAsync(35_000)
    h.line.pause(false)
    await vi.advanceTimersByTimeAsync(6000)
    expect(h.lit()).toEqual([])

    // Звучащего звонка набралось 45 с - голос больше не ждут.
    await vi.advanceTimersByTimeAsync(SPEECH_WAIT_MAX_MS - 11_000)
    expect(h.lit()).toHaveLength(1)
  })

  it('keeps a Computer Use action waiting until the call goes on', async () => {
    const h = harness()
    let isDone = false

    h.line.pause(true)

    const acting = h.desk.beforeAct('c1', new AbortController().signal).then(() => {
      isDone = true
    })

    await settle()
    h.line.hear()
    await settle()
    expect(isDone).toBe(false)

    h.line.pause(false)
    await acting
    expect(isDone).toBe(true)
  })

  it('does not take silence for a yes while the call cannot hear the person', async () => {
    const h = harness()
    const asking = h.desk.ask('c1', { text: 'Is it clear?', critical: false })

    await settle()
    h.line.speak()
    h.line.mute(true)
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS * 3)
    h.line.mute(false)
    h.line.pause(true)
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS * 3)
    expect(h.line.cues).toEqual([])

    h.line.pause(false)
    await vi.advanceTimersByTimeAsync(ASK_SILENCE_MS)
    await expect(asking).resolves.toContain('take the silence as a yes')
  })
})

describe('WalkthroughDesk: the marker and the end', () => {
  it('shows the marker panel for the walkthrough and draws what the person marks', () => {
    const h = harness()

    expect(h.panels.at(-1)).toMatchObject({ tools: { pen: null, hasStrokes: false } })

    h.desk.pick('marker')
    expect(h.frames.at(-1)).toMatchObject({ pen: 'marker', strokes: [] })

    // Случайный щелчок - не пометка.
    h.desk.stroke('marker', [{ x: 5, y: 5 }])
    h.desk.stroke('marker', [
      { x: 10, y: 10 },
      { x: 80, y: 40 },
      { x: 20, y: 60 },
    ])
    expect(h.frames.at(-1)?.strokes).toHaveLength(1)
    expect(h.desk.drawn('c1')).toBe(1)
    expect(h.desk.drawn('c1')).toBe(0)
    expect(h.desk.erase()).toMatchObject({ tools: { pen: null, hasStrokes: false } })
  })

  // ADR 0140: finish кончает показ, а не звонок; ADR 0151: трубку кладёт IDE по тишине человека.
  it('ends the showing once the last words are spoken, and the call goes on', async () => {
    const h = harness()
    const finishing = h.desk.finish('c1')

    await settle()
    h.line.hear()

    await expect(finishing).resolves.toContain('The voice call goes on while the user talks')
    expect(h.line.hangUp).not.toHaveBeenCalled()
    expect(h.line.showing.at(-1)).toBe(false)
    expect(h.panels.at(-1)).toBeNull()
    expect(h.backToChat).toHaveBeenCalledWith('c1')
  })

  it('keeps the showing when the person talks over the last words', async () => {
    const h = harness()
    const finishing = h.desk.finish('c1')

    await settle()
    h.line.hear(false)

    await expect(finishing).resolves.toContain('the showing goes on')
    expect(h.line.showing).toEqual([true])
    expect(h.panels.at(-1)).toMatchObject({ tools: { pen: null } })
  })

  // ADR 0135: конец показа по любой причине возвращает человека к чату.
  it('clears everything and brings the person back to the chat when the call ends', async () => {
    const h = harness()

    await h.desk.highlight('c1', CORNERS, 'One', false)
    h.line.hear()
    await settle()
    h.line.speak()

    const waiting = h.desk.waitForUser('c1', 60_000)

    await settle()
    h.line.hear()
    await settle()
    h.desk.ended('c1', 'lostLine')

    expect(h.frames.at(-1)).toBeNull()
    // Пульт на экране не пропадает молча: сначала пишет, что звонок кончился.
    expect(h.panels.at(-1)).toEqual({ call: null, tools: null })
    expect(h.backToChat).toHaveBeenCalledWith('c1')
    await expect(waiting).resolves.toBe('The showing ended.')

    await vi.advanceTimersByTimeAsync(ENDED_SHOWN_MS)
    expect(h.panels.at(-1)).toBeNull()
  })

  it('does not bring the IDE up when it is quitting', () => {
    const h = harness()

    h.desk.ended('c1', 'shutdown')

    expect(h.backToChat).not.toHaveBeenCalled()
  })
})

describe('WalkthroughDesk: a showing inside the call (ADR 0140)', () => {
  it('starts the showing with the first highlight, not with the call', async () => {
    const h = harness({ showing: false })

    expect(h.panels.filter(Boolean)).toEqual([])

    await h.desk.highlight('c1', CORNERS, 'One', false)

    expect(h.line.showing).toEqual([true])
    expect(h.panels.at(-1)).toMatchObject({
      call: { state: 'listening' },
      tools: { pen: null, hasStrokes: false },
    })
  })

  it('a question starts the showing too', async () => {
    const h = harness({ showing: false })

    void h.desk.ask('c1', { text: 'Is it clear?', critical: false })
    await settle()

    expect(h.line.showing).toEqual([true])
  })

  it('shows the remote while the person is outside the IDE, and hides it when they are back', () => {
    const h = harness({ showing: false })

    h.desk.away(true)
    expect(h.panels.at(-1)).toEqual({
      call: { state: 'listening', tool: null },
      tools: { pen: null, hasStrokes: false },
    })

    h.desk.viewed({ ...CALL_VIEW, state: 'speaking' })
    expect(h.panels.at(-1)).toMatchObject({ call: { state: 'speaking' } })

    h.desk.away(false)
    expect(h.panels.at(-1)).toBeNull()
  })

  it('a call that starts while the person is outside the IDE shows the remote at once', () => {
    const h = harness({ showing: false, away: true })

    expect(h.panels.at(-1)).toMatchObject({
      call: { state: 'listening' },
      tools: { pen: null, hasStrokes: false },
    })
  })

  it('the remote hangs up the call', () => {
    const h = harness({ showing: false })

    h.desk.hangUp()

    expect(h.line.hangUp).toHaveBeenCalled()
  })

  it('a call end brings the IDE up only when the person was away or a showing was going', () => {
    const inside = harness({ showing: false })

    inside.desk.ended('c1', 'hangup')
    expect(inside.backToChat).not.toHaveBeenCalled()
    expect(inside.panels.filter(Boolean)).toEqual([])

    const away = harness({ showing: false })

    away.desk.away(true)
    away.desk.ended('c1', 'hangup')
    expect(away.backToChat).toHaveBeenCalledWith('c1')
  })
})

describe('WalkthroughDesk: the marker for the whole call (ADR 0153)', () => {
  const MARK = [
    { x: 10, y: 10 },
    { x: 80, y: 40 },
    { x: 20, y: 60 },
  ]

  it('gives the person the marker without a showing and keeps the remote up while they mark', () => {
    const h = harness({ showing: false })

    expect(h.panels.filter(Boolean)).toEqual([])

    // Маркер из полосы звонка в IDE: пульт встаёт, чтобы маркер можно было отложить и стереть.
    expect(h.desk.pick('marker')).toMatchObject({
      call: { state: 'listening' },
      tools: { pen: 'marker', hasStrokes: false },
    })
    expect(h.frames.at(-1)).toMatchObject({ pen: 'marker' })

    h.desk.stroke('marker', MARK)
    expect(h.desk.drawn('c1')).toBe(1)
    // Сказал о пометке - маркер отложен, а пометка и пульт остаются.
    expect(h.panels.at(-1)).toMatchObject({ tools: { pen: null, hasStrokes: true } })
    expect(h.line.showing).toEqual([])

    expect(h.desk.userMarks('c1')?.strokes).toHaveLength(1)

    h.desk.erase()
    expect(h.panels.at(-1)).toBeNull()
    expect(h.frames.at(-1)).toBeNull()
  })

  it('keeps the marker on the remote after the showing ends', async () => {
    const h = harness({ away: true })

    h.desk.pick('marker')
    h.desk.stroke('marker', MARK)

    const finishing = h.desk.finish('c1')

    await settle()
    h.line.hear()
    await finishing

    // Пометки показа ушли вместе с ним, маркер - на пульте, пока человек вне IDE.
    expect(h.frames.at(-1)).toBeNull()
    expect(h.panels.at(-1)).toMatchObject({
      call: { state: 'listening' },
      tools: { pen: null, hasStrokes: false },
    })
  })

  it('stops an action of the AI until it looks at what the person marked outside a showing', async () => {
    const h = harness({ showing: false })

    h.desk.pick('marker')
    h.desk.stroke('marker', MARK)
    h.desk.drawn('c1')

    const acting = h.desk.beforeAct('c1', new AbortController().signal)

    await settle()
    h.line.hear()

    await expect(acting).rejects.toThrow('Call user_marks')
  })

  it('a call without the screen has no marker', () => {
    const h = harness({ showing: false })

    h.desk.ended('c1', 'hangup')
    h.desk.pick('marker')

    expect(h.frames.filter(Boolean)).toEqual([])
    expect(h.desk.userMarks('c1')).toBeNull()
  })
})
