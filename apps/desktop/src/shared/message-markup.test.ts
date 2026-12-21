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
import { CARD_CLOSE_NOTE } from './tracker-link'

const CARD_ID = '4604ce08-ffed-4b3e-8101-1f6e4a2d9c11'
const CARD_TEXT = '#412 Прочитать спецификацию\nОписание с "кавычками" и @путём на две строки'
const card = cardReferenceText({
  kind: 'card',
  value: CARD_ID,
  text: CARD_TEXT,
})

describe('разметка вложений в сообщении', () => {
  it('карточка читается тем же выражением, каким записана', () => {
    const [match] = [...card.matchAll(CARD_MARKUP)]

    expect(match?.[1]).toBe(CARD_ID)
    // Строка для модели о закрытии (ADR 0265) чипу не принадлежит: на нём - только текст карточки.
    expect(match?.[2]).toBe(CARD_TEXT)
  })

  it('карточка из сообщения до ADR 0265, без строки о закрытии, читается так же', () => {
    const [match] = [...card.replace(`\n${CARD_CLOSE_NOTE}\n`, '').matchAll(CARD_MARKUP)]

    expect(match?.[2]).toBe(CARD_TEXT)
  })

  it('модель читает в карточке и группе, что сделанное закрывает сама (ADR 0265)', () => {
    const group = groupReferenceText({ kind: 'group', value: 'g1', text: 'Ревью · 0 tasks' })

    for (const text of [card, group]) {
      expect(text).toContain('tracker_save_card')
      expect(text).toContain('done: true')
      expect(text).toContain('without being asked')
    }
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
