import { it, expect, describe } from 'vitest'

import type { PreviewMenuTarget } from './PreviewContextMenu.types'
import { blockSpan, plainLine, editorPlace, selectedLines } from './PreviewContextMenu.utils'

const SOURCE = [
  '# Подготовка стенда', // 1
  '', // 2
  'Эти три сценария стоит пройти **первыми**.', // 3
  '', // 4
  '1. Войти в Payment Hub под `user1`.', // 5
  '2. Business day schedule → загрузить расписание.', // 6
  '3. Monitoring → Messages: найти пару [camt.018](docs/camt.md).', // 7
  '', // 8
  '| Путь | Что |', // 9
  '| --- | --- |', // 10
  '| /to-cbs/post-payment | Зачисление |', // 11
  '', // 12
]

describe('plainLine', () => {
  it('reads a source line the way the sheet shows it', () => {
    // Сравнение без пробелов: разметка в исходнике сдвигает их («под `user1`.» - «под user1.»).
    expect(plainLine('1. Войти в Payment Hub под `user1`.')).toBe('войтивpaymenthubподuser1.')
    expect(plainLine('> - [x] **Готово**, см. [доку](a.md)')).toBe('готово,см.доку')
    expect(plainLine('| /to-cbs/post-payment | Зачисление |')).toBe(
      '/to-cbs/post-paymentзачисление',
    )
  })
})

describe('blockSpan', () => {
  it('runs to the next mark, the last block to the end of the file', () => {
    expect(blockSpan(5, [1, 3, 5, 9], 12)).toEqual({ from: 5, to: 8 })
    expect(blockSpan(9, [1, 3, 5, 9], 12)).toEqual({ from: 9, to: 12 })
  })
})

describe('selectedLines', () => {
  const list = { from: 5, to: 8 }

  it('finds the list item a selection sits in, not the whole list', () => {
    expect(selectedLines(SOURCE, list, list, 'Business day schedule → загрузить')).toEqual({
      from: 6,
      to: 6,
    })
  })

  it('spans the lines from the start of a selection to its end, across blocks', () => {
    const table = { from: 9, to: 12 }

    expect(
      selectedLines(SOURCE, list, table, 'загрузить расписание.\nMonitoring\n…\tЗачисление'),
    ).toEqual({ from: 6, to: 11 })
  })

  it('finds a list item whose source has inline code next to punctuation', () => {
    expect(selectedLines(SOURCE, list, list, 'Payment Hub под user1.')).toEqual({ from: 5, to: 5 })
    expect(selectedLines(SOURCE, list, list, 'найти пару camt.018')).toEqual({ from: 7, to: 7 })
  })

  it('finds text behind inline markup', () => {
    const paragraph = { from: 3, to: 4 }

    expect(selectedLines(SOURCE, paragraph, paragraph, 'стоит пройти первыми')).toEqual({
      from: 3,
      to: 3,
    })
  })

  it('falls back to the blocks without blank tails when the text does not match', () => {
    expect(selectedLines(SOURCE, list, list, 'нет такого текста')).toEqual({ from: 5, to: 7 })
  })
})

describe('editorPlace', () => {
  const target = (selection: PreviewMenuTarget['selection']): PreviewMenuTarget => ({
    at: { x: 0, y: 0 },
    selection,
    line: 9,
    link: null,
    code: null,
  })

  it('selects the text in one line, the lines of a longer selection, or the block start', () => {
    expect(editorPlace(target({ text: ' Business day ', lines: { from: 6, to: 6 } }))).toEqual({
      line: 6,
      find: 'Business day',
    })
    expect(editorPlace(target({ text: 'a\nb', lines: { from: 5, to: 7 } }))).toEqual({
      line: 5,
      endLine: 7,
    })
    expect(editorPlace(target(null))).toEqual({ line: 9 })
  })
})
