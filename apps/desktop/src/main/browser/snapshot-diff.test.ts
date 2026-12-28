import { it, expect, describe } from 'vitest'

import type { SnapshotEntry } from './ax-snapshot'
import { diffSnapshots } from './snapshot-diff'

/** Снимок из строк с отступами, как его видит модель: ссылка - key, у текста - его номер в «tN». */
const side = (text: string, truncated = false) => {
  const stack: string[] = []
  const entries = text
    .split('\n')
    .filter((line) => line.trim())
    .map((raw): SnapshotEntry => {
      const depth = (/^ */.exec(raw)?.[0].length ?? 0) / 2
      const [, id, body = ''] = /^(?:(t\d+)\|)?(.*)$/.exec(raw.trim()) ?? []
      const ref = /\[ref=([^\]]+)\]/.exec(body)?.[1] ?? null
      const key = ref ?? id ?? body

      stack.length = depth
      stack.push(key)

      return {
        key,
        parent: stack.at(-2) ?? null,
        depth,
        line: body,
        ref,
        ...(body.includes('[unreadable]') ? { isUnread: true } : {}),
      }
    })

  return { entries, truncated }
}

const BASE = `
- heading "Trains" [ref=e1]
- list "Results" [ref=e2]
  - listitem [ref=e3]
    - button "Select" [ref=e4]
  - listitem [ref=e5]
    - button "Select" [ref=e6]
- button "Next" [disabled] [ref=e7]`

describe('разница двух снимков', () => {
  it('ничего не поменялось - пусто', () => {
    expect(diffSnapshots(side(BASE), side(BASE))).toBe('')
  })

  it('новый вид строки, новое и пропавшее - под своим элементом', () => {
    const after = `
- heading "Trains" [ref=e1]
- list "Results" [ref=e2]
  - listitem [ref=e8]
    - button "Select" [ref=e9]
  - listitem [ref=e5]
    - button "Selected" [pressed] [ref=e6]
- button "Next" [ref=e7]`

    expect(diffSnapshots(side(BASE), side(after))).toBe(
      [
        'at the top level of the page:',
        '~ - button "Next" [ref=e7]',
        'in list "Results" [ref=e2]:',
        '+ - listitem [ref=e8] (before e5)',
        '+   - button "Select" [ref=e9]',
        'x - listitem [ref=e3] (and 1 inside it)',
        'in listitem [ref=e5]:',
        '~ - button "Selected" [pressed] [ref=e6]',
      ].join('\n'),
    )
  })

  it('соседи поменялись местами - порядок строкой, без повтора содержимого', () => {
    const after = `
- heading "Trains" [ref=e1]
- list "Results" [ref=e2]
  - listitem [ref=e5]
    - button "Select" [ref=e6]
  - listitem [ref=e3]
    - button "Select" [ref=e4]
- button "Next" [disabled] [ref=e7]`

    expect(diffSnapshots(side(BASE), side(after))).toBe(
      ['in list "Results" [ref=e2]:', 'order now: e5 e3'].join('\n'),
    )
  })

  it('элемент переехал под другой - целиком на новом месте и не «пропал» на старом', () => {
    const after = `
- heading "Trains" [ref=e1]
- list "Results" [ref=e2]
  - listitem [ref=e5]
    - button "Select" [ref=e6]
- dialog "Chosen" [ref=e10]
  - listitem [ref=e3]
    - button "Select" [ref=e4]
- button "Next" [disabled] [ref=e7]`

    expect(diffSnapshots(side(BASE), side(after))).toBe(
      [
        'at the top level of the page:',
        '+ - dialog "Chosen" [ref=e10] (before e7)',
        '+   - listitem [ref=e3]',
        '+     - button "Select" [ref=e4]',
      ].join('\n'),
    )
  })

  it('текст перерисован новым узлом: тот же - не перемена, другой - новый вид строки', () => {
    const before = side('- region "Cart" [ref=e1]\n  t5|- text: Total 10\n  t6|- text: VAT incl.')
    const same = side('- region "Cart" [ref=e1]\n  t7|- text: Total 10\n  t8|- text: VAT incl.')
    const other = side('- region "Cart" [ref=e1]\n  t9|- text: Total 25\n  t6|- text: VAT incl.')

    expect(diffSnapshots(before, same)).toBe('')
    expect(diffSnapshots(before, other)).toBe(
      ['in region "Cart" [ref=e1]:', '~ - text: Total 25'].join('\n'),
    )
  })

  it('внутри фрейма - под его элементом; фрейм не прочёлся - его содержимое не «пропало»', () => {
    const before = side(`
- iframe "Pay" [ref=e1] [frame=f1]
  - textbox "Card" [ref=f1e2]
  - button "Pay" [disabled] [ref=f1e3]`)
    const typed = side(`
- iframe "Pay" [ref=e1] [frame=f1]
  - textbox "Card" [ref=f1e2]: "4111"
  - button "Pay" [ref=f1e3]`)
    const lost = side('- iframe "Pay" [ref=e1] [unreadable]')

    expect(diffSnapshots(before, typed)).toBe(
      [
        'in iframe "Pay" [ref=e1]:',
        '~ - textbox "Card" [ref=f1e2]: "4111"',
        '~ - button "Pay" [ref=f1e3]',
      ].join('\n'),
    )
    expect(diffSnapshots(before, lost)).toBe(
      ['at the top level of the page:', '~ - iframe "Pay" [ref=e1] [unreadable]'].join('\n'),
    )
  })

  it('снимок обрезан: ушедшее за край - не «пропало», а пропавшее до края - да', () => {
    const before = side(
      `
- button "A" [ref=e1]
- button "B" [ref=e2]
- button "C" [ref=e3]
- button "D" [ref=e4]`,
      true,
    )
    const after = side(
      `
- alert "New" [ref=e5]
- button "A" [ref=e1]
- button "C" [ref=e3]`,
      true,
    )

    expect(diffSnapshots(before, after)).toBe(
      [
        'at the top level of the page:',
        '+ - alert "New" [ref=e5] (before e1)',
        'x - button "B" [ref=e2]',
      ].join('\n'),
    )
  })

  it('пропало много - первые строками, остальные одними ссылками', () => {
    const rows = Array.from({ length: 8 }, (_, index) => `  - row "R${index}" [ref=e${index + 2}]`)
    const text = diffSnapshots(
      side(`- table [ref=e1]\n${rows.join('\n')}`),
      side('- table [ref=e1]'),
    )

    expect(text.split('\n')).toEqual([
      'in table [ref=e1]:',
      ...rows.slice(0, 4).map((row) => `x ${row.trim()}`),
      'x e6, e7, e8, e9',
    ])
  })
})
