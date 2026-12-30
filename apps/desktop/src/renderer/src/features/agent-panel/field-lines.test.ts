// @vitest-environment happy-dom
import { it, expect, describe, afterEach } from 'vitest'

import type { DraftChip } from '@shared/message-draft'

import { anchorLineStarts } from './field-anchors'
import { extractTokens } from './field-dom'
import { insertOwnLine } from './field-lines'

/** Поле из строк с кареткой «|»: «[]» - чип, «<br>» - перенос браузера, прочее - текст. */
const fieldOf = (...parts: string[]) => {
  const root = document.createElement('div')
  const chips = new Map<Node, DraftChip>()
  const caret = document.createRange()
  const makeChip = (value: string) => {
    const node = document.createElement('span')

    chips.set(node, { kind: 'file', value })

    return node
  }

  document.body.append(root)
  caret.setStart(root, 0)

  for (const part of parts) {
    const at = part.indexOf('|')
    const text = part.replace('|', '')

    if (text === '') caret.setStart(root, root.childNodes.length)
    else if (text === '[]') root.append(makeChip('old'))
    else if (text === '<br>') root.append(document.createElement('br'))
    else {
      const node = document.createTextNode(text)

      root.append(node)
      if (at >= 0) caret.setStart(node, at)
    }
  }

  caret.collapse(true)

  const isChip = (node: Node) => chips.has(node)

  return {
    root,
    /** Кладёт цитату со знаком у каретки: поле строкой, новая цитата - «Q», каретка - «|». */
    add: (from: Range = caret, mark = '+') => {
      const end = insertOwnLine(
        root,
        from,
        [makeChip('Q'), document.createTextNode(` ${mark}`)],
        isChip,
      )

      anchorLineStarts(root, isChip)

      return end
    },
    text: () =>
      extractTokens(root, (node) => chips.get(node))
        .map((token) =>
          token.kind === 'text' ? token.value : token.chip.value === 'Q' ? 'Q' : '[]',
        )
        .join(''),
  }
}

/** Что останется в поле, если нажать плюс при такой каретке. */
const plusAt = (...parts: string[]): string => {
  const field = fieldOf(...parts)

  field.add()

  return field.text()
}

afterEach(() => document.body.replaceChildren())

describe('цитата со знаком - своей строкой', () => {
  it('пустое поле - без лишнего переноса', () => {
    expect(plusAt('|')).toBe('Q +')
  })

  it('каретка в начале строки - туда, набранное уходит строкой ниже', () => {
    expect(plusAt('|hello')).toBe('Q +\nhello')
    expect(plusAt('one\n|two')).toBe('one\nQ +\ntwo')
    expect(plusAt('|', '[]', ' tail')).toBe('Q +\n[] tail')
    expect(plusAt('one\n', '|', '[]')).toBe('one\nQ +\n[]')
  })

  it('каретка на пустой строке - на неё, второй перенос не нужен', () => {
    // Последний «\n» - запасной перенос поля под кареткой, в сообщение он не идёт.
    expect(plusAt('one\n|\n')).toBe('one\nQ +')
    expect(plusAt('one\n|\ntwo')).toBe('one\nQ +\ntwo')
    expect(plusAt('one', '<br>', '|', '<br>')).toBe('one\nQ +')
  })

  it('каретка дальше по строке - новой строкой под ней, фраза не рвётся', () => {
    expect(plusAt('one|')).toBe('one\nQ +')
    expect(plusAt('on|e')).toBe('one\nQ +')
    expect(plusAt('on|e\ntwo')).toBe('one\nQ +\ntwo')
    expect(plusAt('on|e ', '[]', ' tail\ntwo')).toBe('one [] tail\nQ +\ntwo')
    expect(plusAt('[]', '| +')).toBe('[] +\nQ +')
    expect(plusAt('on|e', '<br>', 'two')).toBe('one\nQ +\ntwo')
  })

  it('каретка - сразу за знаком: следующая цитата встаёт под этой, слова - к знаку', () => {
    const field = fieldOf('one\n|two')
    const first = field.add()

    expect(first.startContainer.textContent).toBe(' +')
    expect(first.startOffset).toBe(2)

    first.startContainer.textContent = ' + but later'
    first.setStart(first.startContainer, 4)
    first.collapse(true)
    field.add(first, '-')

    expect(field.text()).toBe('one\nQ + but later\nQ -\ntwo')
  })
})
