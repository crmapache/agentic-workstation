import { it, expect, describe } from 'vitest'

import { packPicture } from '@agentic-workstation/live-view/picture-bytes'
import type { LivePicture } from '@agentic-workstation/live-view/view'

import { LiveWatch } from './live-watch'

const setup = () => {
  const sent: object[] = []
  const views: unknown[] = []
  const pictures: LivePicture[] = []
  const live = new LiveWatch((agentId, message) => sent.push({ agentId, ...message }))
  const target = (conversationId: string) => ({
    agentId: 'ide',
    conversationId,
    pictures: true,
    view: (view: unknown) => views.push(view),
    picture: (picture: LivePicture) => pictures.push(picture),
  })

  return { live, sent, views, pictures, target }
}

const PICTURE = { jpeg: new Uint8Array([7]), pointer: null }

describe('живая картинка на телефоне', () => {
  it('просит, отвечает на кадр «показал» и просит снова на новых ключах', () => {
    const { live, sent, pictures, target } = setup()

    live.watch(target('c1'))
    live.shown('ide', { n: 5, picture: packPicture(PICTURE) })
    live.opened('ide')
    live.opened('other')

    expect(pictures).toEqual([PICTURE])
    expect(sent).toMatchObject([
      { act: 'watch', conversationId: 'c1', pictures: true },
      { act: 'seen', n: 5 },
      { act: 'watch', conversationId: 'c1' },
    ])
  })

  it('новая просьба заменяет прежнюю: слова о прежней - мимо, её отписка новую не снимает', () => {
    const { live, sent, views, target } = setup()
    const stopFirst = live.watch(target('c1'))
    const stopSecond = live.watch(target('c2'))

    stopFirst()
    live.told('ide', { p: 1, k: 'live', conversationId: 'c1', view: null })
    expect(views).toEqual([])
    expect(sent).toHaveLength(2)

    stopSecond()
    expect(sent.at(-1)).toMatchObject({ act: 'stop' })
  })
})
