import { it, expect, describe } from 'vitest'

import { hasCardNumber, foreignNumbers, splitCardNumbers } from './card-numbers'

/** Номера сообщения, которые станут ссылками: на доске есть все. */
const cardsIn = (message: string, isGrowing = false): number[] => {
  const foreign = foreignNumbers(message, isGrowing)

  return splitCardNumbers(message, (number) => !foreign.has(number)).flatMap((piece) =>
    piece.kind === 'card' ? [piece.number] : [],
  )
}

describe('номера карточек в тексте чата', () => {
  it('номер отдельным словом - карточка, со знаками фразы вокруг', () => {
    expect(cardsIn('Когда сделать первый срез (#627)? Взять #702 сейчас.')).toEqual([627, 702])
    expect(cardsIn('- **#656:** в описании, #470: ждём Стаса')).toEqual([656, 470])
    expect(cardsIn('проверка записана на #627.')).toEqual([627])
    expect(cardsIn('новая колонка, #639-#641;')).toEqual([639, 641])
  })

  it('часть слова, адреса, сущности и номер с нуля - не карточка', () => {
    expect(cardsIn('C#7, a#12, it&#39;s, ##5, #12px, #7а, #007, #0, /work/#4')).toEqual([])
    expect(cardsIn('https://example.com/page#12')).toEqual([])
  })

  it('куски складываются в исходный текст, чужой номер остаётся текстом', () => {
    const text = 'Влит #41, на доске #702 и #703.'
    const pieces = splitCardNumbers(text, (number) => number === 702)

    expect(pieces).toEqual([
      { kind: 'text', text: 'Влит #41, на доске ' },
      { kind: 'card', text: '#702', number: 702 },
      { kind: 'text', text: ' и #703.' },
    ])
    expect(pieces.map((piece) => piece.text).join('')).toBe(text)
    expect(splitCardNumbers('', () => true)).toEqual([])
  })

  it('пул-реквест, issue и сборка - не карточка', () => {
    expect(cardsIn('Сейчас сторож считает, что у PR #663 нет решения')).toEqual([])
    expect(cardsIn('**PR** #663, [PR #249](x), PR: #488, pull request #12, MR #7')).toEqual([])
    expect(cardsIn('Пул-реквест #5, пулреквеста #6, issue #8, сборка #1395')).toEqual([])
  })

  it('номер в скобках после PR - карточка, по которой он сделан', () => {
    expect(cardsIn('Nathan одобрил PR (#598). Открыть PR (#599, #665).')).toEqual([598, 599, 665])
    expect(cardsIn('Оба ответа ушли в PR #663 (#600)')).toEqual([600])
  })

  it('перечень после слова PR - весь из пул-реквестов', () => {
    expect(cardsIn('PR #660, #663 и #665 влиты, карточка #700 закрыта')).toEqual([700])
    expect(cardsIn('Delivered: PR #479, #480, and #481')).toEqual([])
  })

  it('слово внутри другого слова пул-реквеста не делает', () => {
    expect(cardsIn('APR #12, спр #13, print #14')).toEqual([12, 13, 14])
  })

  it('названный пул-реквестом один раз - пул-реквест во всём сообщении', () => {
    expect(cardsIn('PR #476 смержен. Доставка #476 прошла, на доске #470.')).toEqual([470])
    expect(cardsIn('Влит #488: https://github.com/a/b/pull/488')).toEqual([])
    expect(cardsIn('#12 в https://stash.cma.se/projects/A/repos/b/pull-requests/12')).toEqual([])
    expect(cardsIn('#600 ждёт https://github.com/a/b/pull/663')).toEqual([600])
  })

  it('недопечатанный номер ждёт следующего знака, повторённый - нет', () => {
    expect(cardsIn('Взять #70', true)).toEqual([])
    expect(cardsIn('Взять #702', true)).toEqual([])
    expect(cardsIn('Взять #702 ', true)).toEqual([702])
    expect(cardsIn('Карточка #702. Взять #702', true)).toEqual([702, 702])
    expect(cardsIn('Взять #702')).toEqual([702])
  })

  it('есть ли что искать - ответ один и тот же, сколько ни спрашивай', () => {
    expect([1, 2, 3].map(() => hasCardNumber('взять #702'))).toEqual([true, true, true])
    expect(hasCardNumber('# Заголовок, C#7')).toBe(false)
  })
})
