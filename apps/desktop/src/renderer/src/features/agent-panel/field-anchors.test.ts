// @vitest-environment happy-dom
import { it, expect, describe, afterEach } from 'vitest'

import {
  isAnchor,
  joinLines,
  snapCaret,
  neighbourAt,
  anchorBefore,
  withoutAnchors,
  lineBreakBefore,
  anchorLineStarts,
  extendPastAnchor,
} from './field-anchors'
import { charBefore, extractTokens, placeCaretBefore } from './field-dom'
import { pickChip, pickedChip } from './field-pointer'

const ANCHOR = '​'

/** Поле на странице: строки - текстом, null - чипом, 'BR' - переносом браузера. */
const fieldOf = (...parts: (string | null)[]) => {
  const root = document.createElement('div')
  const chips = new Set<Node>()

  for (const part of parts) {
    if (part === null) {
      const chip = document.createElement('span')

      chips.add(chip)
      root.append(chip)
    } else if (part === 'BR') {
      root.append(document.createElement('br'))
    } else {
      root.append(document.createTextNode(part))
    }
  }

  document.body.append(root)

  const isChip = (node: Node) => chips.has(node)

  return {
    root,
    isChip,
    chipOf: (node: Node) => (isChip(node) ? { kind: 'file' as const, value: 'a.ts' } : undefined),
  }
}

/** Поле строкой: текст как есть, опора - ⚓, чип - [], <br> - BR. */
const layout = (root: HTMLElement): string =>
  Array.from(root.childNodes)
    .map((node) =>
      node instanceof Text
        ? node.data.replaceAll(ANCHOR, '⚓')
        : node.nodeName === 'BR'
          ? 'BR'
          : '[]',
    )
    .join('|')

const select = (container: Node, offset: number) => {
  window.getSelection()?.collapse(container, offset)
}

const caret = () => {
  const range = window.getSelection()?.getRangeAt(0)

  return { node: range?.startContainer, offset: range?.startOffset }
}

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.replaceChildren()
})

describe('пометка чипа в начале строки', () => {
  it('стоит у чипа под другой строкой и уходит вместе с переносом', () => {
    const { root, isChip } = fieldOf(null, ' +\n', null)
    const marks = () =>
      [...root.children].map((chip) => chip.hasAttribute('data-line-start')).join(' ')

    anchorLineStarts(root, isChip)
    expect(marks()).toBe('false true')

    root.childNodes[1]!.textContent = ' + '
    anchorLineStarts(root, isChip)
    expect(marks()).toBe('false false')
  })
})

describe('опора каретки перед чипом в начале строки', () => {
  it('ставится только перед чипом, который начинает не первую строку', () => {
    const { root, isChip } = fieldOf(null, ' first\n', null, ' mid ', null, '\n', null)

    anchorLineStarts(root, isChip)

    // Начало поля - начало блока: там Chromium держит каретку сам.
    expect(layout(root)).toBe('[]| first\n|⚓|[]| mid |[]|\n|⚓|[]')
  })

  it('лишняя уходит: перед чипом встал текст, и набранное в опору чистится', () => {
    const { root, isChip } = fieldOf('a\n', `${ANCHOR}Q`, null)

    anchorLineStarts(root, isChip)

    expect(layout(root)).toBe('a\n|Q|[]')

    const joined = fieldOf('a', ANCHOR, null)

    anchorLineStarts(joined.root, joined.isChip)

    expect(layout(joined.root)).toBe('a|[]')
  })

  it('заглушка <br>, которую Chromium ставит, когда стёрли букву перед чипом, - прочь', () => {
    const { root, isChip } = fieldOf('a\n', 'BR', null, ' b')

    anchorLineStarts(root, isChip)

    expect(layout(root)).toBe('a\n|⚓|[]| b')

    // <br> в конце поля - перенос человека (запасной перенос Chromium), его не трогать.
    const tail = fieldOf(null, ' a', 'BR')

    anchorLineStarts(tail.root, tail.isChip)

    expect(layout(tail.root)).toBe('[]| a|BR')
  })

  it('в куски, текст и соседние символы опора не попадает', () => {
    const { root, isChip, chipOf } = fieldOf('a\n', null, ' b')

    anchorLineStarts(root, isChip)

    const anchor = root.childNodes[1]

    if (!anchor) throw new Error('no anchor')

    expect(isAnchor(anchor)).toBe(true)
    expect(extractTokens(root, chipOf)).toEqual([
      { kind: 'text', value: 'a\n' },
      { kind: 'chip', chip: { kind: 'file', value: 'a.ts' } },
      { kind: 'text', value: ' b' },
    ])
    expect(withoutAnchors(`x${ANCHOR}y`)).toBe('xy')

    const range = document.createRange()

    range.setStart(anchor, 1)
    // За опорой - перенос: пробел перед новым чипом не нужен.
    expect(charBefore(range)).toBe('\n')
  })
})

describe('каретка у опоры', () => {
  it('места до опоры, которые на экране - начало строки, уходят за её букву', () => {
    const { root, isChip } = fieldOf('a\n', null)

    anchorLineStarts(root, isChip)

    const [text, anchor] = Array.from(root.childNodes)

    if (!text || !anchor) throw new Error('no nodes')

    for (const [node, offset] of [
      [anchor, 0],
      [text, 2],
      [root, 1],
      [root, 2],
    ] as const) {
      select(node, offset)
      snapCaret(root)
      expect(caret()).toEqual({ node: anchor, offset: 1 })
    }

    // Конец прежней строки (перед переносом) - своё место, его не трогать.
    select(text, 1)
    snapCaret(root)
    expect(caret()).toEqual({ node: text, offset: 1 })
  })

  it('стрелка влево - в конец прежней строки, Backspace склеивает строки', () => {
    const { root, isChip } = fieldOf('ab\n', null, ' c')

    anchorLineStarts(root, isChip)

    const [text, anchor] = Array.from(root.childNodes)

    if (!(text instanceof Text) || !(anchor instanceof Text)) throw new Error('no nodes')

    select(anchor, 1)

    const range = window.getSelection()?.getRangeAt(0)

    if (!range) throw new Error('no range')

    expect(anchorBefore(range)).toBe(anchor)

    const back = lineBreakBefore(anchor)

    expect([back?.startContainer, back?.startOffset]).toEqual([text, 2])

    joinLines(root, anchor)
    anchorLineStarts(root, isChip)

    expect(layout(root)).toBe('ab|[]| c')

    // Каретка - между текстом и чипом (каким узлом это записано, решает браузер).
    const { node, offset } = caret()

    if (!node || offset === undefined) throw new Error('no caret')

    expect(neighbourAt(root, node, offset, 'after')).toBe(root.childNodes[1])
    expect(charBefore(window.getSelection()!.getRangeAt(0))).toBe('b')
  })

  it('сосед у границы - через опору; посреди текста соседа нет', () => {
    const { root, isChip } = fieldOf('a\n', null, 'bc')

    anchorLineStarts(root, isChip)

    const [text, anchor, chip, tail] = Array.from(root.childNodes)

    if (!text || !anchor || !chip || !tail) throw new Error('no nodes')

    expect(neighbourAt(root, text, 2, 'after')).toBe(chip)
    expect(neighbourAt(root, anchor, 1, 'after')).toBe(chip)
    expect(neighbourAt(root, root, 2, 'before')).toBe(text)
    expect(neighbourAt(root, tail, 1, 'after')).toBeNull()
  })
})

describe('чип, выделенный нажатием', () => {
  it('выделен целиком; Shift тянет выделение от прежнего начала через весь чип', () => {
    const { root, chipOf } = fieldOf('ab ', null, ' cd')
    const [head, chip] = Array.from(root.childNodes)

    if (!head || !(chip instanceof HTMLElement)) throw new Error('no nodes')

    pickChip(root, chip, false)
    expect(pickedChip(root, chipOf)).toBe(chip)

    select(head, 1)
    pickChip(root, chip, true)

    const range = window.getSelection()?.getRangeAt(0)

    expect([range?.startContainer, range?.startOffset]).toEqual([head, 1])
    expect([range?.endContainer, range?.endOffset]).toEqual([root, 2])
    // Выделено больше чипа - это уже не «выделен чип».
    expect(pickedChip(root, chipOf)).toBeNull()
  })
})

describe('каретка по номеру куска', () => {
  it('опора не сдвигает номер: каретка после вырезания встаёт перед своим куском', () => {
    const { root, isChip } = fieldOf('a\n', null, ' b')

    anchorLineStarts(root, isChip)
    placeCaretBefore(root, 2)

    expect(caret()).toEqual({ node: root, offset: 3 })
  })
})

describe('Shift со стрелкой у опоры', () => {
  it('влево - сразу в конец прежней строки, вправо - сразу через чип', () => {
    const { root, isChip } = fieldOf('ab\n', null, ' c')

    anchorLineStarts(root, isChip)

    const [text, anchor] = Array.from(root.childNodes)

    if (!text || !anchor) throw new Error('no nodes')

    select(anchor, 1)
    expect(extendPastAnchor(root, 'backward')).toBe(true)
    expect([window.getSelection()?.focusNode, window.getSelection()?.focusOffset]).toEqual([
      text,
      2,
    ])

    select(text, 3)
    expect(extendPastAnchor(root, 'forward')).toBe(true)
    expect([window.getSelection()?.focusNode, window.getSelection()?.focusOffset]).toEqual([
      root,
      3,
    ])

    // Посреди текста - стрелка браузера.
    select(text, 1)
    expect(extendPastAnchor(root, 'backward')).toBe(false)
    expect(extendPastAnchor(root, 'forward')).toBe(false)
  })
})
