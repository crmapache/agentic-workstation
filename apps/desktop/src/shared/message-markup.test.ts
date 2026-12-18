import { it, expect, describe } from 'vitest'

import {
  hasMarkup,
  spokenText,
  CARD_MARKUP,
  referenceText,
  cardReferenceText,
  groupReferenceText,
  overlapReferenceText,
} from './message-markup'

const CARD_ID = '4604ce08-ffed-4b3e-8101-1f6e4a2d9c11'
const card = cardReferenceText({
  kind: 'card',
  value: CARD_ID,
  text: '#412 Прочитать спецификацию\nОписание с "кавычками" и @путём на две строки',
})

describe('разметка вложений в сообщении', () => {
  it('карточка читается тем же выражением, каким записана', () => {
    const [match] = [...card.matchAll(CARD_MARKUP)]

    expect(match?.[1]).toBe(CARD_ID)
    expect(match?.[2]?.split('\n', 1)[0]).toBe('#412 Прочитать спецификацию')
  })

  it('словами человека: карточка - номером и заголовком, а не тегом со ссылкой', () => {
    expect(spokenText(`${card}Сделай по ней`)).toBe('#412 Прочитать спецификацию\nСделай по ней')
  })

  it('группа - заголовком и числом задач, накладка - заголовком разбора, кусок файла - путём', () => {
    const group = groupReferenceText({
      kind: 'group',
      value: 'g1',
      text: 'Ревью · 2 tasks\n#1 Первая - to do - aw://tracker/card/a',
    })
    const overlap = overlapReferenceText({
      kind: 'overlap',
      value: 'a"b',
      text: 'Overlap: Standup / Demo\nподробности',
    })
    const snippet = referenceText({
      kind: 'ref',
      value: 'src/a.ts',
      range: 'L3-L4',
      text: 'const a = "1"\nconst b = 2',
    })

    expect(spokenText(`${group}${overlap}${snippet}Глянь`)).toBe(
      'Ревью · 2 tasks\nOverlap: Standup / Demo\n@src/a.ts (L3-L4)\nГлянь',
    )
  })

  it('оборванный тег - подписью, если она дошла, иначе пропадает', () => {
    expect(spokenText(card.slice(0, card.indexOf('Описание') + 5))).toBe(
      '#412 Прочитать спецификацию',
    )
    expect(spokenText(`Сделай: ${card.slice(0, 40)}`)).toBe('Сделай: ')
    expect(hasMarkup(card.slice(0, 40))).toBe(true)
  })

  it('слова о теге, набранные руками, - не разметка', () => {
    const typed = 'Почини <tracker-card> в заголовке'

    expect(hasMarkup(typed)).toBe(false)
    expect(spokenText(typed)).toBe(typed)
  })
})
