import { it, expect } from 'vitest'

import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'
import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import { chipThreadsOf } from './PageFrame.utils'

it('в чат едут выбранные ветки без удалённых слов, гости и ИИ помечены', () => {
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
      messages: [
        say('1', 'g1'),
        say('2', 'g1', true),
        say('3', OWNER),
        { ...say('5', OWNER), by: 'Claude', ai: 'claude' },
      ],
    },
    { id: 'b', at: { quote: 'other' }, messages: [say('4', 'g2')] },
  ]

  expect(chipThreadsOf(threads, ['a'])).toEqual([
    {
      id: 'a',
      about: 'the price',
      messages: [
        { by: 'Lena', side: 'guest', text: 'words 1' },
        { by: 'Max', side: 'author', text: 'words 3' },
        { by: 'Claude', side: 'ai', text: 'words 5' },
      ],
    },
  ])
})
