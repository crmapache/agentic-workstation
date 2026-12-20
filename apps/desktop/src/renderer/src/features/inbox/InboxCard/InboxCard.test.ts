import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { it, expect, describe, beforeAll } from 'vitest'

import type { InboxItem } from '@shared/inbox'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { inboxItem } from '../__fixtures__/inbox-item'
import en from '../../../locales/en.json'
import { InboxCard } from './InboxCard'

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  })
})

const shown = (patch: Partial<InboxItem>, collapsible = true): string =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(InboxCard, { item: inboxItem(patch), collapsible }),
    ),
  )

/** Подписи кнопок шапки и тела: у значка имя - aria-label. */
const labels = (html: string): string[] =>
  [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((match) => match[1] ?? '')

describe('значки шапки уведомления (ADR 0256)', () => {
  it('у закрытого - «в новый чат» и ссылка, а закрыть его уже нечем', () => {
    const closed = labels(shown({ kind: 'report', doneAt: 5, outcome: 'dismissed' }))

    expect(closed).toEqual(expect.arrayContaining(['Send to new chat', 'Copy link']))
    expect(closed).not.toContain('Dismiss')
  })

  it('у открытого стоят между «New» и крестиком, в окне прогона - тоже', () => {
    const open = shown({})

    expect(open.indexOf('New<')).toBeLessThan(open.indexOf('Send to new chat'))
    expect(labels(open)).toEqual(
      expect.arrayContaining(['Send to new chat', 'Copy link', 'Dismiss']),
    )
    expect(labels(shown({}, false))).toContain('Copy link')
  })
})
