import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { it, expect, describe, beforeAll } from 'vitest'

import type { InboxItem } from '@shared/inbox'
import type { WorkspaceState } from '@shared/workspace'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { inboxItem } from '../__fixtures__/inbox-item'
import { useNoticeTools } from '../NoticeMenu/NoticeMenu.hooks'
import { NoticeMenuItems } from '../NoticeMenu/parts/NoticeMenuItems'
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

/** Меню «⋯» открытым: закрытое пунктов не рисует. */
const OpenMenu = ({ item }: { item: InboxItem }) =>
  createElement(NoticeMenuItems, { ...useNoticeTools(item), onClose: () => undefined })

const menu = (client: QueryClient = new QueryClient()): string =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(OpenMenu, { item: inboxItem({}) }),
    ),
  )

describe('значки шапки уведомления', () => {
  it('у открытого - «New», пальцы, крестик и меню с самого края, в окне прогона - те же без «New»', () => {
    const open = shown({})

    expect(open.indexOf('New<')).toBeLessThan(open.indexOf('"Useful"'))
    expect(labels(open)).toEqual(['Useful', 'Not useful', 'Dismiss', 'Expand', 'More'])
    expect(labels(shown({}, false))).toEqual(['Useful', 'Not useful', 'Dismiss', 'More'])
  })

  it('у закрытого - пальцы и меню, а закрыть его уже нечем', () => {
    const closed = shown({ kind: 'report', doneAt: 5, outcome: 'dismissed' })

    expect(labels(closed)).toEqual(['Useful', 'Not useful', 'Expand', 'More'])
  })

  it('выбранный палец нажат, второй - нет (ADR 0308)', () => {
    const pressed = (html: string) =>
      [...html.matchAll(/aria-label="([^"]+)" aria-pressed="true"/g)].map((match) => match[1])

    expect(pressed(shown({}))).toEqual([])
    expect(pressed(shown({ rating: 'down' }))).toEqual(['Not useful'])
  })

  it('напоминание до своего срока оценивать не за что', () => {
    expect(labels(shown({ kind: 'reminder', arrivedAt: 0 }))).toEqual(['Dismiss', 'Expand', 'More'])
  })
})

describe('меню уведомления (ADR 0256, 0271)', () => {
  it('чату негде начаться - пункт погашен, ссылка есть', () => {
    const html = menu()

    expect(html).toContain('Send to new chat')
    expect(html).toMatch(/disabled/)
    expect(html).toContain('Copy link')
  })

  it('при открытой панели провайдера пункт называет его, меню сбоку нет', () => {
    const client = new QueryClient()
    const workspace: WorkspaceState = {
      projects: [{ id: 'p', name: 'alpha', rootPath: '/alpha' }],
      activeProjectId: 'p',
      recentProjects: [],
    }

    client.setQueryData(QUERY_KEYS.workspace, workspace)

    // Раскладка по умолчанию: справа открыта панель Claude Code.
    const html = menu(client)

    expect(html).toContain('Send to new chat in Claude Code')
    expect(html).not.toContain('Codex')
    expect(menu()).toContain('Codex')
  })
})
