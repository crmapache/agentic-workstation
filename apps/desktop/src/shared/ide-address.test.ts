import { it, expect, describe } from 'vitest'

import { artifactLink } from './artifact-link'
import { ideAddressOf, unfinishedAddress } from './ide-address'
import { meetingLink } from './meeting-link'
import { noticeLink } from './notice-link'
import { dayGroupId } from './tracker-days'
import { cardLink, groupLink } from './tracker-link'

const ID = '56b5b1e9-bdc6-4807-a782-8476e640f313'

describe('адрес IDE в чате', () => {
  it('каждый вид читается из адреса, который пишет сама IDE', () => {
    const key = 'google-1|me@example.com/ev_1.a(b)|2026-12-30T10:00:00Z'

    expect(ideAddressOf(artifactLink(ID))).toEqual({ kind: 'artifact', id: ID })
    expect(ideAddressOf(`${artifactLink(ID)}/comments/ab-cd`)).toEqual({ kind: 'artifact', id: ID })
    expect(ideAddressOf(cardLink(ID))).toEqual({ kind: 'card', id: ID })
    expect(ideAddressOf(groupLink(ID))).toEqual({ kind: 'group', id: ID })
    expect(ideAddressOf(noticeLink(ID))).toEqual({ kind: 'notice', id: ID })
    expect(ideAddressOf(meetingLink(key))).toEqual({ kind: 'meeting', id: key })
    expect(ideAddressOf(meetingLink('ics|Созвон в 5!|'))).toEqual({
      kind: 'meeting',
      id: 'ics|Созвон в 5!|',
    })
  })

  it('день недельного листа и карточки без срока - тоже группы', () => {
    for (const id of [dayGroupId(ID, '2026-12-30'), dayGroupId(ID, null)])
      expect(ideAddressOf(` ${groupLink(id)} `)).toEqual({ kind: 'group', id })
  })

  it('пример из справки, обрывок, фраза с адресом и голый id - не адрес', () => {
    const link = artifactLink(ID)

    for (const text of [
      'aw://artifact/<id>',
      'aw://tracker/card/<id>',
      'aw://tracker/group/...',
      'aw://calendar/meeting/<id>',
      'aw://calendar/meeting/google-1',
      link.slice(0, -1),
      `${link}0`,
      `Страница: ${link}`,
      ID,
      'https://example.com',
    ])
      expect(ideAddressOf(text)).toBeNull()
  })

  it('недопечатанный адрес - только на самом конце сообщения', () => {
    expect(unfinishedAddress('Встреча: aw://calendar/meeting/a%7Cb')).toBe(
      'aw://calendar/meeting/a%7Cb',
    )
    expect(unfinishedAddress('Встреча: aw://calendar/meeting/a%7Cb ')).toBe('')
    expect(unfinishedAddress('Готово')).toBe('')
  })
})
