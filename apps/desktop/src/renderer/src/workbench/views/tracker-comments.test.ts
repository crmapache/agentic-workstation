import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { it, vi, expect } from 'vitest'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import en from '../../locales/en.json'
import { ConversationLogContext } from '../../state/conversation-log.context'
import { Markdown } from '../../features/agent-panel/Markdown/Markdown'
import { CommentItem } from '../../features/tracker/CardComments/parts/CommentItem'

it('комментарий и решение сохраняют дословный текст блоков и разметку вокруг них', async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  })

  const draft = '**черновик**\n\n- строка'
  const letter = '# письмо'
  const reply = '**ответ получен**'
  const item = createElement(CommentItem, {
    comment: {
      id: 'note',
      cardId: 'task',
      text: [
        '**Ответ**',
        '',
        '- Проверить',
        '',
        '```',
        draft,
        '```',
        '',
        '```text',
        letter,
        '```',
      ].join('\n'),
      author: { kind: 'person' },
      createdAt: 1,
      editedAt: null,
      files: [],
      status: 'resolved',
      due: null,
      resolution: { by: { kind: 'person' }, at: 2, text: ['```', reply, '```'].join('\n') },
    },
    editing: false,
    today: 0,
    actions: {
      edit: vi.fn(),
      cancel: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      resolve: vi.fn(),
      reopen: vi.fn(),
      setOpen: vi.fn(),
    },
  })
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(ConversationLogContext, { value: { Feed: () => null, Text: Markdown } }, item),
    ),
  )

  expect(html).not.toContain('```')
  expect(html).toMatch(/<strong\b[^>]*>Ответ<\/strong>/)
  expect(html.match(/<li\b/g)).toHaveLength(1)
  const blocks = html.match(/<pre\b[^>]*>[\s\S]*?<\/pre>/g)

  expect(blocks?.map((block) => block.replace(/<[^>]+>/g, ''))).toEqual([draft, letter, reply])
})
