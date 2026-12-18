import { it, expect, describe } from 'vitest'

import { bannerOf } from './inbox-banner'
import { blankItem } from './inbox-items'

describe('banner of a notification', () => {
  it('says who in the subtitle and keeps the lines of the gist without markup', () => {
    const banner = bannerOf(
      blankItem({
        kind: 'reminder',
        title: 'Demo',
        source: 'Calendar',
        body: 'In 10 min · **10:00 - 10:30** · Support  \n\n## Microsoft Teams Meeting',
      }),
    )

    expect(banner).toEqual({
      title: 'Demo',
      subtitle: 'Calendar',
      body: 'In 10 min · 10:00 - 10:30 · Support\nMicrosoft Teams Meeting',
    })
  })

  it('names the project first in the subtitle, before who sent it', () => {
    const report = blankItem({ kind: 'report', title: 'Budget hold', source: 'Budget hold' })
    const message = blankItem({
      kind: 'message',
      title: 'Dwayne replied',
      source: 'Chair question',
    })

    expect(bannerOf(report, 'roas-radar').subtitle).toBe('roas-radar')
    expect(bannerOf(message, 'gorilla-logic').subtitle).toBe('gorilla-logic · Chair question')
    expect(bannerOf(message).subtitle).toBe('Chair question')
  })
})
