import { it, expect } from 'vitest'

import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'
import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import { chipThreadsOf } from './PageFrame.utils'

it('в чат едут выбранные ветки без удалённых слов, гости помечены', () => {
  const say = (id: string, uid: string, gone = false) => ({
    id,
    uid,
    by: uid === OWNER ? 'Max' : 'Lena',
    time: 0,
    text: `words ${id}`,
    ...(gone && { gone }),
  })
  const threads: Thread[] = [
    {
      id: 'a',
      at: { quote: 'the price' },
      messages: [say('1', 'g1'), say('2', 'g1', true), say('3', OWNER)],
    },
    { id: 'b', at: { quote: 'other' }, messages: [say('4', 'g2')] },
  ]

  expect(chipThreadsOf(threads, ['a'])).toEqual([
    {
      id: 'a',
      about: 'the price',
      messages: [
        { by: 'Lena', isGuest: true, text: 'words 1' },
        { by: 'Max', isGuest: false, text: 'words 3' },
      ],
    },
  ])
})
