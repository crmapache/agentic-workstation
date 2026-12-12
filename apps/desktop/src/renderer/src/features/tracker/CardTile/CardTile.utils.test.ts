import { it, expect, describe } from 'vitest'

import { cardPreview } from './CardTile.utils'

describe('cardPreview', () => {
  it('описание без адресов - как есть, без метки ссылки', () => {
    expect(cardPreview('Внутри: ревью зонтика целиком на проде.')).toEqual({
      text: 'Внутри: ревью зонтика целиком на проде.',
      host: null,
      more: 0,
    })
  })

  it('адрес вынут из строки вместе с двоеточием перед ним, хост - без www', () => {
    expect(
      cardPreview('Сценарий Task to Prod: https://www.notion.so/p/433997e07a6d817e9d04f1c7'),
    ).toEqual({ text: 'Сценарий Task to Prod', host: 'notion.so', more: 0 })
  })

  it('строка из одного адреса уходит целиком, остальные строки остаются', () => {
    expect(
      cardPreview('Записано строкой в Decisions:\nhttps://app.notion.com/p/41d9\nИтог - в таблицу'),
    ).toEqual({
      text: 'Записано строкой в Decisions:\nИтог - в таблицу',
      host: 'app.notion.com',
      more: 0,
    })
  })

  it('адрес посреди фразы - без двойного пробела и пробела перед знаком фразы', () => {
    expect(cardPreview('См. https://site.com/a, там всё')).toEqual({
      text: 'См., там всё',
      host: 'site.com',
      more: 0,
    })
  })

  it('разных адресов несколько - хост первого и сколько ещё; повтор не считается', () => {
    expect(
      cardPreview('https://a.com/1 https://b.com/2\nhttps://a.com/1\nhttps://c.com/3'),
    ).toEqual({ text: '', host: 'a.com', more: 2 })
  })

  it('`код` и **жирное** - просто текстом', () => {
    expect(cardPreview('Запустить `/rr-plan` **сегодня**').text).toBe('Запустить /rr-plan сегодня')
  })

  it('пустые строки на месте вынутых адресов не копятся', () => {
    expect(cardPreview('Раз\n\nhttps://a.com\n\n\nДва').text).toBe('Раз\n\nДва')
  })
})
