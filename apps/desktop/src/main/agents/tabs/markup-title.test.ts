import { it, expect, describe } from 'vitest'

import type { TitleSource, Conversation } from '@shared/conversation'

import type { HistoryName } from '../panel/new-tab'
import { renameMarkupTitle } from './markup-title'

const BROKEN = '<tracker-card link="aw://tracker/card/4604ce08-ffed-4b3e-810…'

const tab = (title: string, titleSource: TitleSource) => {
  const runtime = {
    meta: { title, titleSource, projectPath: '/p', sessionId: 's1' } as Conversation,
    update: (change: Partial<Conversation>) => {
      runtime.meta = { ...runtime.meta, ...change }
    },
  }

  return runtime
}

const journal = (name: HistoryName | undefined) => () => Promise.resolve(name)

describe('имя вкладки, записанное тегом вложения', () => {
  it('берётся заново из журнала', async () => {
    const runtime = tab(BROKEN, 'heuristic')

    await renameMarkupTitle(runtime, journal({ title: '#412 Ревью дизайна', source: 'heuristic' }))

    expect(runtime.meta).toMatchObject({ title: '#412 Ревью дизайна', titleSource: 'heuristic' })
  })

  it('тег с рангом модели (Codex отдавал начало сообщения именем) - тоже заново', async () => {
    const runtime = tab(BROKEN, 'llm')

    await renameMarkupTitle(runtime, journal({ title: '#412 Ревью дизайна', source: 'heuristic' }))

    expect(runtime.meta).toMatchObject({ title: '#412 Ревью дизайна', titleSource: 'heuristic' })
  })

  it('журнал промолчал, а от имени ничего не осталось - заглушка до следующего сообщения', async () => {
    const runtime = tab(BROKEN, 'heuristic')

    await renameMarkupTitle(runtime, journal(null))

    expect(runtime.meta).toMatchObject({ title: '', titleSource: 'default' })
  })

  it('имя без тега и имя от человека не трогаются', async () => {
    const asked: string[] = []
    const ask = (_path: string, id: string) => {
      asked.push(id)

      return Promise.resolve(null)
    }

    for (const runtime of [tab('Fix login', 'heuristic'), tab(BROKEN, 'user')]) {
      const before = { ...runtime.meta }

      await renameMarkupTitle(runtime, ask)
      expect(runtime.meta).toEqual(before)
    }

    expect(asked).toEqual([])
  })
})
