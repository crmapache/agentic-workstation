import { it, vi, expect, describe } from 'vitest'

import type { Motion } from '../browser/human-motion'
import { ComputerError } from './computer-error'
import type { Rect, ShotFrame } from './computer-geometry'
import { ComputerHand } from './computer-hand'
import { MAC_KEYMAP, parseChord } from './computer-keys'
import type { InputDriver, ScreenElement } from './computer.types'
import { ScreenSender } from './screen-send'
import { paneIndex, collectTexts } from './screen-text'
import type { FieldKind } from './screen-text'
import type { UiaPort, UiaElementRef } from './uia-element'
import { uiaConversation } from './uia-text'

// Отправка сообщения людям на экране (ADR 0240): обычные клик и Return набранное не отправляют,
// send сверяет поле, вложения и переписку прямо перед нажатием.

const AREA = { x: 0, y: 0, width: 1000, height: 800 }

const instant: Motion = { random: () => 0.5, now: () => 0, sleep: () => Promise.resolve() }

/** Экран чата: поле с фокусом и переписка вокруг - живым состоянием; события ввода пишутся. */
const screen = (kind: FieldKind = 'area', guardsSends = true) => {
  const events: string[] = []
  const pointer = { x: 10, y: 10 }
  const state = {
    field: '' as string | null,
    conversation: ['Ana', 'Hola, ¿mañana a las 10?', '10:41'],
    under: { role: 'button', name: 'Send', app: 'Telegram', isActionable: true } as ScreenElement,
  }
  const input: InputDriver = {
    cursor: () => ({ ...pointer }),
    mouse: (motion, at) => {
      pointer.x = at.x
      pointer.y = at.y

      if (motion === 'down') {
        events.push('click')
        state.field = ''
      }
    },
    key: (code, isDown) => {
      if (!isDown) return

      events.push(`key:${code}`)

      if (code === MAC_KEYMAP.returnKey && state.field !== null) state.field = ''
    },
    text: (chunk) => {
      state.field = `${state.field ?? ''}${chunk}`
    },
    typing: { chunk: 50, holdMs: 0, gapMs: 0 },
    scroll: () => undefined,
    heldFlags: () => 0,
    isButtonHeld: () => false,
    elementAt: () => ({ element: state.under }),
    screenText: {
      focused: () => ({ kind, text: state.field, app: 'Telegram' }),
      conversation: () => state.conversation,
    },
  }
  const hand = new ComputerHand(input, instant, MAC_KEYMAP, () => guardsSends)

  return { hand, events, state, signal: new AbortController().signal }
}

const RETURN = parseChord('return', MAC_KEYMAP)
const FRAME = {} as ShotFrame

describe('обычные действия не отправляют набранное', () => {
  it('клик по «Send» при набранном тексте - отказ, без набранного - клик', async () => {
    const { hand, events, state, signal } = screen()

    state.field = 'Mañana a las 11'

    await expect(
      hand.click(
        { x: 50, y: 50 },
        AREA,
        { button: 'left', count: 1, modifiers: [], expect: 'Send' },
        signal,
      ),
    ).rejects.toThrow(/Use the send tool/)
    expect(events).toEqual([])

    state.field = ''
    await hand.click(
      { x: 50, y: 50 },
      AREA,
      { button: 'left', count: 1, modifiers: [], expect: 'Send' },
      signal,
    )
    expect(events).toEqual(['click'])
  })

  // ADR 0247: отправку держит код только у поручения без человека, в чате - правило пояснения.
  it('в обычном разговоре клик по «Send» и Return при набранном идут', async () => {
    const { hand, events, state, signal } = screen('area', false)

    state.field = 'Continue'
    await hand.click(
      { x: 50, y: 50 },
      AREA,
      { button: 'left', count: 1, modifiers: [], expect: 'Send' },
      signal,
    )
    state.field = 'Continue'
    await hand.press(RETURN, 1, signal)

    expect(events).toEqual(['click', `key:${MAC_KEYMAP.returnKey}`])
  })

  it('Return при набранном - отказ; Shift+Return - перевод строки; в однострочном поле Return идёт', async () => {
    const { hand, events, state, signal } = screen()

    state.field = 'Hola'

    await expect(hand.press(RETURN, 1, signal)).rejects.toBeInstanceOf(ComputerError)
    await hand.press(parseChord('shift+return', MAC_KEYMAP), 1, signal)

    const line = screen('line')

    line.state.field = 'agentic workstation'
    await line.hand.press(RETURN, 1, line.signal)

    expect(events.some((event) => event === `key:${MAC_KEYMAP.returnKey}`)).toBe(true)
    expect(line.events).toEqual([`key:${MAC_KEYMAP.returnKey}`])
  })

  it('type с submit в поле сообщения - отказ до набора', async () => {
    const { hand, state, signal } = screen()

    await expect(hand.type('ok', signal, true)).rejects.toThrow(/one blind step/)
    expect(state.field).toBe('')
  })
})

describe('send на экране', () => {
  const request = { text: 'Mañana a las 11', files: [], at: null, expect: undefined, chord: RETURN }

  it('набрано не здесь - сначала посмотреть самой, потом уходит без второго одобрения', async () => {
    const { hand, events, state, signal } = screen()
    const sender = new ScreenSender(hand)

    state.field = 'Mañana a las 11'

    await expect(sender.send('chat-1', FRAME, request, signal)).rejects.toThrow(
      /nothing to compare the conversation with.*don't ask the user/s,
    )
    expect(events).toEqual([])
    expect(await sender.send('chat-1', FRAME, request, signal)).toMatch(/Sent/)
  })

  // ADR 0255: черновик открывался в строке поиска Telegram, и весь чат сходил за новые сообщения.
  it('чат найден через строку поиска того же приложения - переписка чата не новость', async () => {
    const { hand, state, signal } = screen()
    const sender = new ScreenSender(hand)
    const chat = state.conversation

    state.conversation = ['Chats', 'Ana', 'Grupo']
    sender.beforeTyping('chat-1', 'Mañana')
    await hand.type('Mañana', signal)

    state.field = ''
    state.conversation = chat
    sender.beforeTyping('chat-1', 'Mañana a las 11')
    await hand.type('Mañana a las 11', signal)

    expect(await sender.send('chat-1', FRAME, request, signal)).toMatch(/Sent/)
  })

  it('набор прервали и повторили поверх - новое считается с начала первого набора', async () => {
    const { hand, state, signal } = screen()
    const sender = new ScreenSender(hand)

    sender.beforeTyping('chat-1', 'Mañana a las 11')
    await hand.type('Mañana', signal)
    state.conversation = [...state.conversation, 'Mejor el jueves']
    sender.beforeTyping('chat-1', 'Mañana a las 11')
    state.field = 'Mañana a las 11'

    await expect(sender.send('chat-1', FRAME, request, signal)).rejects.toThrow(/> Mejor el jueves/)
  })

  it('приложение очищает поле не сразу - «ушло», а не «могло не уйти»', async () => {
    const { hand, state, signal } = screen()
    const sender = new ScreenSender(hand)
    let asked = 0

    sender.beforeTyping('chat-1', 'Mañana a las 11')
    await hand.type('Mañana a las 11', signal)
    vi.spyOn(hand, 'pressToSend').mockResolvedValue()
    vi.spyOn(hand, 'pause').mockImplementation(() => {
      asked += 1
      if (asked === 3) state.field = ''

      return Promise.resolve()
    })

    expect(await sender.send('chat-1', FRAME, request, signal)).toMatch(/Sent/)
    expect(asked).toBe(3)
  })

  it('пришло новое сообщение - стоп с его текстом; после нового одобрения - уходит', async () => {
    const { hand, events, state, signal } = screen()
    const sender = new ScreenSender(hand)

    sender.beforeTyping('chat-1', 'Mañana a las 11')
    await hand.type('Mañana a las 11', signal)
    state.conversation = [...state.conversation, 'Ana', 'Mejor el jueves', '10:44']

    await expect(sender.send('chat-1', FRAME, request, signal)).rejects.toThrow(/> Mejor el jueves/)
    expect(events).toEqual([])

    const said = await sender.send('chat-1', FRAME, request, signal)

    expect(said).toMatch(/Sent/)
    expect(events).toEqual([`key:${MAC_KEYMAP.returnKey}`])
  })

  it('текст поля не тот - не отправляет', async () => {
    const { hand, events, signal } = screen()
    const sender = new ScreenSender(hand)

    sender.beforeTyping('chat-1', 'Mañana a las 12')
    await hand.type('Mañana a las 12', signal)

    await expect(sender.send('chat-1', FRAME, request, signal)).rejects.toThrow(
      /differ from line 1/,
    )
    expect(events).toEqual([])
  })

  it('приложение не отдаёт текст поля - не отправляет', async () => {
    const { hand, state, signal } = screen()
    const sender = new ScreenSender(hand)

    sender.beforeTyping('chat-1', 'Mañana a las 11')
    state.field = null

    await expect(sender.send('chat-1', FRAME, request, signal)).rejects.toThrow(
      /does not report the text/,
    )
  })
})

describe('обход дерева', () => {
  type Fake = { name: string; kids: Fake[]; box?: Rect }

  const tree = (name: string, ...kids: Fake[]): Fake => ({ name, kids })

  const ops = (skip = '') => ({
    texts: (node: Fake) => [node.name],
    isSkipped: (node: Fake) => node.name === skip,
    forEachChild: (node: Fake, visit: (child: Fake) => boolean) => {
      for (const kid of node.kids) if (!visit(kid)) break
    },
    boxOf: (node: Fake) => node.box ?? null,
  })

  it('поле с фокусом пропускается вместе с детьми, предел узлов обрывает обход', () => {
    const root = tree('chat', tree('Ana'), tree('field', tree('draft')), tree('10:41'))

    expect(collectTexts(root, ops('field'))).toEqual({
      lines: ['chat', 'Ana', '10:41'],
      isComplete: true,
    })
    expect(collectTexts(root, ops(), null, { nodes: 2, depth: 10, ms: 1000 })).toEqual({
      lines: ['chat', 'Ana'],
      isComplete: false,
    })
  })

  // ADR 0255: у Telegram список чатов и лента лежат в окне рядом, без своих предков.
  it('список чатов сбоку от поля не входит, строка ленты слева от поля - входит', () => {
    const at = (box: Rect, name: string, ...kids: Fake[]): Fake => ({ name, kids, box })
    const root = tree(
      'window',
      at({ x: 0, y: 0, width: 360, height: 650 }, 'chats', tree('Bea: ¿vienes?')),
      at({ x: 360, y: 0, width: 800, height: 4000 }, 'feed', {
        ...at({ x: 370, y: 600, width: 40, height: 20 }, 'Ok'),
      }),
    )
    const column = { field: { x: 450, y: 650, width: 600, height: 26 }, windowHeight: 700 }

    expect(collectTexts(root, ops(), column).lines).toEqual(['window', 'feed', 'Ok'])
  })

  it('текст, который сказала сама строка ленты, вложенным узлом не повторяется', () => {
    const row = (...kids: Fake[]): Fake => ({
      name: 'Ana\nMejor el jueves',
      kids,
      box: { x: 360, y: 0, width: 800, height: 40 },
    })
    const column = { field: { x: 450, y: 650, width: 600, height: 26 }, windowHeight: 700 }
    const seen = tree('feed', row(tree('Mejor el jueves')), row())

    expect(collectTexts(seen, ops(), column).lines).toEqual([
      'feed',
      'Ana',
      'Mejor el jueves',
      'Ana',
      'Mejor el jueves',
    ])
  })

  it('переписка - первый предок выше 60% окна; не нашлось - окно', () => {
    expect(paneIndex([40, 90, 700, 800], 800)).toBe(2)
    expect(paneIndex([40, null, 90], 800)).toBe(2)
  })

  it('Windows: колонка чата без поля, каждый объект освобождён', () => {
    const released: string[] = []
    const element = (
      name: string,
      height: number,
      parent: () => UiaElementRef | null,
      kids: UiaElementRef[] = [],
    ): UiaElementRef => ({
      controlType: () => 50020,
      name: () => name,
      processId: () => 1,
      parent,
      release: () => released.push(name),
      box: () => ({ x: 0, y: 0, width: 800, height }),
      firstChild: () => kids[0] ?? null,
      nextSibling: () => null,
    })
    const desktop = element('desktop', 1080, () => null)
    const window = element('window', 800, () => desktop)
    const field = element('field', 40, () => pane)
    const message = element('Mejor el jueves', 30, () => pane)
    const pane: UiaElementRef = {
      ...element('pane', 700, () => window),
      firstChild: () => message,
    }
    const port: UiaPort = {
      windowPid: () => 1,
      elementAt: () => null,
      appName: () => 'Teams',
      focused: () => field,
      same: (a, b) => a.name() === b.name(),
    }

    expect(uiaConversation(port)).toEqual(['pane', 'Mejor el jueves'])
    expect(released).toEqual(
      expect.arrayContaining(['field', 'pane', 'window', 'desktop', 'Mejor el jueves']),
    )
  })
})
