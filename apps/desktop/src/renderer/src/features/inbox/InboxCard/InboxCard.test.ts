import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { it, expect, describe, beforeAll } from 'vitest'

import type { InboxItem } from '@shared/inbox'
import type { WorkspaceState } from '@shared/workspace'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { inboxItem } from '../__fixtures__/inbox-item'
import en from '../../../locales/en.json'
import { QUERY_KEYS } from '../../../state/query-keys'
import { InboxCard } from './InboxCard'

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  })
})

const shown = (
  patch: Partial<InboxItem>,
  collapsible = true,
  client: QueryClient = new QueryClient(),
): string =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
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

  it('при открытой панели провайдера «в новый чат» называет его и меню не открывает (ADR 0271)', () => {
    const client = new QueryClient()
    const workspace: WorkspaceState = {
      projects: [{ id: 'p', name: 'alpha', rootPath: '/alpha' }],
      activeProjectId: 'p',
      recentProjects: [],
    }

    client.setQueryData(QUERY_KEYS.workspace, workspace)

    // Раскладка по умолчанию: справа открыта панель Claude Code.
    const html = shown({}, true, client)

    expect(labels(html)).toContain('Send to new chat in Claude Code')
    expect(html).not.toMatch(/popovertarget/i)
    // Чату негде начаться - остаётся меню.
    expect(shown({})).toMatch(/popovertarget/i)
  })
})
