import { it, expect, describe } from 'vitest'

import { draftTitle } from './conversation.utils'

describe('временное имя вкладки по первому сообщению', () => {
  it('одна строка, длинное - по слову с многоточием', () => {
    expect(draftTitle('Почини\n  вход')).toBe('Почини вход')
    expect(draftTitle(`${'слово '.repeat(20)}конец`)).toBe(`${Array(10).fill('слово').join(' ')}…`)
  })

  it('карточка трекера из чата - её номером и заголовком, как на чипе, а не тегом', () => {
    const text =
      '<tracker-card link="aw://tracker/card/4604ce08-ffed-4b3e-8101-1f6e4a2d9c11">\n#412 Ревью дизайна\nДлинное описание карточки\n</tracker-card>\nРаботай по ней'

    expect(draftTitle(text)).toBe('#412 Ревью дизайна Работай по ней')
  })
})
