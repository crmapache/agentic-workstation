import { it, expect, describe } from 'vitest'

import { ComputerError } from './computer-error'
import { MAC_KEYMAP, parseChord } from './computer-keys'
import type { Point, ElementLookup } from './computer.types'
import { FileGuard } from './file-guard'
import type { FileGuardHost } from './file-guard'
import { createWindowsFilePanel } from './win-file-panel'

// Файлы на экране в проекте с замком (ADR 0302): окно выбора проходит IDE, вставка и перетаскивание
// файлов закрыты.

const COPY = '/shelf/id/file/invoice.pdf'

/** Экран: окно выбора, что в поле пути, какие приложения под точками; рука пишет, что сделала. */
const screen = (options: { hasGoToFolder?: boolean; typedAs?: string; closes?: boolean } = {}) => {
  const { hasGoToFolder = true, typedAs, closes = true } = options
  const done: string[] = []
  const state = { isOpen: false, field: '', apps: ['Finder', 'Slack'], label: '' }
  let returns = 0
  const host: FileGuardHost = {
    panel: { hasFocus: () => state.isOpen, isAt: () => state.isOpen },
    keys: MAC_KEYMAP,
    hasGoToFolder,
    elementAt: ({ x }: Point): ElementLookup => ({
      element: { role: 'x', name: state.label, app: state.apps[x] ?? '', isActionable: false },
    }),
    hand: {
      press: (chord) => {
        const isReturn = chord.key === MAC_KEYMAP.returnKey

        done.push(isReturn ? 'return' : `key:${chord.key ?? ''}`)
        if (isReturn) returns += 1
        if (closes && returns === (hasGoToFolder ? 2 : 1)) state.isOpen = false

        return Promise.resolve()
      },
      type: (text) => {
        done.push(`type:${text}`)
        state.field = typedAs ?? text

        return Promise.resolve()
      },
      pause: () => Promise.resolve(),
      screenText: () => ({
        focused: () => ({ kind: 'line', text: state.field, app: 'Slack' }),
        conversation: () => [],
      }),
    },
  }

  return { guard: new FileGuard(host), done, state }
}

const attach = (guard: FileGuard) => guard.attach(COPY, 'invoice.pdf', new AbortController().signal)

const free = { pasteRefusal: () => Promise.resolve(null) }
const held = { pasteRefusal: () => Promise.resolve('The clipboard holds old.pdf.') }
const chord = (keys: string) => parseChord(keys, MAC_KEYMAP)

describe('окно выбора файла', () => {
  it('в открытом окне модель не печатает, не жмёт и не нажимает, а закрыть может', async () => {
    const { guard, state } = screen()

    state.isOpen = true

    expect(() => guard.beforeTyping()).toThrow(ComputerError)
    await expect(guard.beforeClick(free, { x: 0, y: 0 })).rejects.toThrow(/call attach_file/)
    await expect(guard.beforeKey(free, chord('return'))).rejects.toThrow(/Nothing was pressed/)
    await expect(guard.beforeKey(free, chord('escape'))).resolves.toBeUndefined()
  })

  it('путь к проверенной копии набирает IDE и открывает её', async () => {
    const { guard, done, state } = screen()

    state.isOpen = true

    await expect(attach(guard)).resolves.toMatch(/Picked invoice.pdf/)
    expect(done.filter((step) => !step.startsWith('key:'))).toEqual([
      `type:${COPY}`,
      'return',
      'return',
    ])
  })

  it('на Windows путь - прямо в поле имени, «Открыть» - один раз', async () => {
    const { guard, done, state } = screen({ hasGoToFolder: false })

    state.isOpen = true

    await expect(attach(guard)).resolves.toMatch(/Picked/)
    expect(done.filter((step) => step === 'return')).toHaveLength(1)
  })

  it('окна нет, путь подменён подсказкой, окно не закрылось - файл не приложен', async () => {
    await expect(attach(screen().guard)).rejects.toThrow(/No file dialog is open/)

    const changed = screen({ typedAs: '/shelf/id/file/invoice-old.pdf' })

    changed.state.isOpen = true
    await expect(attach(changed.guard)).rejects.toThrow(/changed the path/)
    expect(changed.done).not.toContain('return')

    const stuck = screen({ closes: false })

    stuck.state.isOpen = true
    await expect(attach(stuck.guard)).rejects.toThrow(/still open/)
  })
})

describe('вставка и перетаскивание', () => {
  it('вставка файла закрыта и клавишами, и меню; текст вставляется', async () => {
    const { guard, state } = screen()

    await expect(guard.beforeKey(held, chord('cmd+v'))).rejects.toThrow(/old.pdf/)
    await expect(guard.beforeKey(held, chord('cmd+shift+v'))).rejects.toThrow(/old.pdf/)
    await expect(guard.beforeKey(held, chord('cmd+c'))).resolves.toBeUndefined()
    await expect(guard.beforeKey(free, chord('cmd+v'))).resolves.toBeUndefined()

    state.label = 'Вставить'
    await expect(guard.beforeClick(held, { x: 0, y: 0 })).rejects.toThrow(/Nothing was pasted/)
  })

  it('между приложениями тащить нельзя, внутри одного - можно', () => {
    const { guard, state } = screen()

    expect(() => guard.beforeDrag({ x: 0, y: 0 }, { x: 1, y: 0 })).toThrow(/Finder to Slack/)
    expect(() => guard.beforeDrag({ x: 1, y: 0 }, { x: 1, y: 5 })).not.toThrow()

    state.apps = []
    expect(() => guard.beforeDrag({ x: 0, y: 0 }, { x: 0, y: 5 })).toThrow(/unknown app/)
  })
})

describe('окно выбора файла на Windows', () => {
  const panel = (className: string, items: number[]) =>
    createWindowsFilePanel(
      () => ({
        foregroundWindow: () => 'dialog',
        windowFromPoint: () => 'button',
        ancestor: () => 'dialog',
        className: (_window, buffer) => {
          buffer.write(className, 'utf16le')

          return className.length
        },
        dialogItem: (_window, id) => (items.includes(id) ? 'field' : null),
      }),
      (point) => point,
    )

  it('общий диалог с полем имени cmb13 - выбор, без него - сохранение или вопрос', () => {
    expect(panel('#32770', [0x47c]).hasFocus()).toBe(true)
    expect(panel('#32770', [0x47c]).isAt({ x: 1, y: 1 })).toBe(true)
    expect(panel('#32770', []).hasFocus()).toBe(false)
    expect(panel('Chrome_WidgetWin_1', [0x47c]).hasFocus()).toBe(false)
  })
})
