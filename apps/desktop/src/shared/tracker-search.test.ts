import { it, expect, describe } from 'vitest'

import { wordRanges, searchWords, titleRanges } from './tracker-search'

const cut = (text: string, query: string) =>
  wordRanges(text, searchWords(query)).map(({ start, length }) => text.slice(start, start + length))

describe('слова запроса', () => {
  it('цифры - и номер, и текст; с решёткой - только номер; одна решётка - ничего', () => {
    expect(searchWords('412')).toEqual([{ text: '412', digits: '412' }])
    expect(searchWords('#412')).toEqual([{ text: null, digits: '412' }])
    expect(searchWords(' # ')).toEqual([])
    expect(searchWords('Лимиты  #7')).toEqual([
      { text: 'лимиты', digits: null },
      { text: null, digits: '7' },
    ])
  })
})

describe('где в тексте стоят слова', () => {
  it('кусок слова, без учёта регистра и ё', () => {
    expect(cut('Поддержка банков', 'БАНК')).toEqual(['банк'])
    expect(cut('Счёт и счета', 'счет')).toEqual(['Счёт', 'счет'])
  })

  it('место верное и там, где сворачивание меняет длину: й двумя знаками, акценты', () => {
    const decomposed = 'мой чай'.normalize('NFD')

    expect(cut(`${decomposed} готов`, 'готов')).toEqual(['готов'])
    expect(cut(decomposed, 'чай').map((one) => one.normalize('NFC'))).toEqual(['чай'])
    expect(cut('Teléfono 😀 móvil', 'movil')).toEqual(['móvil'])
  })
})

describe('что красить в подписи карточки', () => {
  const card = { title: 'Лимит 41 строки', number: 412 }

  it('начало номера с решёткой и слова заголовка после него', () => {
    const label = '#412 Лимит 41 строки'
    const marked = titleRanges(card, searchWords('41 лимит')).map(({ start, length }) =>
      label.slice(start, start + length),
    )

    expect(marked).toEqual(['#41', 'Лимит', '41'])
  })

  it('номер, который не начинается с набранного, не красится; без номера - только заголовок', () => {
    expect(titleRanges(card, searchWords('#12'))).toEqual([])
    expect(titleRanges({ title: 'Лимит', number: null }, searchWords('лимит'))).toEqual([
      { start: 0, length: 5 },
    ])
  })
})
