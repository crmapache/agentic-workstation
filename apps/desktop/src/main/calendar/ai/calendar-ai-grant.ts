import type { CalendarFailure } from '@shared/calendar'
import { hostOfUrl } from '@shared/secret-sites'
import { MINUTE_MS } from '@shared/time-units'

import type { AiSource } from '../calendar-sync'
import type { LaunchGrant, PinnedSignIn } from '../../connectors/gateway/launches'

/** Чтение страницы - минуты: листание недель рукой со скоростью человека. Дольше - зависло. */
export const BROWSER_MS = 8 * MINUTE_MS
/** Со входом - ещё подтверждение на телефоне: до трёх минут ожидания сверху. */
export const BROWSER_SIGN_IN_MS = 12 * MINUTE_MS
export const SCREEN_MS = 10 * MINUTE_MS

/**
 * Инструменты чтения календаря. Скриптов, загрузки, чужих вкладок и списка вкладок человека нет:
 * читать календарь они не помогают, а страница могла бы уговорить модель на них.
 */
const BROWSER_TOOLS = [
  'open',
  'navigate',
  'snapshot',
  'screenshot',
  'scroll',
  'wait',
  'back',
  'forward',
  'reload',
  'finish',
  'close_tab',
]
const BROWSER_CLICK_TOOLS = ['click', 'press', 'hover']
/** Набор - только для входа: процесс с закреплением печатает лишь секреты хранилища (ADR 0177). */
const BROWSER_SIGN_IN_TOOLS = ['type']
const SCREEN_TOOLS = ['screenshot', 'zoom', 'open_app', 'scroll', 'click', 'key']

/** Общая запись входа хранилища - без значений: сайты для закрепления и есть ли код. */
export type SignInEntry = { id: string; title: string; urls: readonly string[]; hasTotp: boolean }

/**
 * Сбой браузера, после которого стоит прочитать экран: страница не пустила, не нашлась, ИИ не
 * справился. Остановил человек или нет самого ИИ - экран не поможет.
 */
export const isScreenWorthy = (failure: CalendarFailure): boolean =>
  !['cancelled', 'provider-missing', 'provider-unsupported'].includes(failure)

/**
 * Допуск чтения в браузере: инструменты, профиль Chrome и сайты - календаря и записи входа
 * (вход Microsoft живёт не на домене Outlook). Клики со входом есть всегда: без них не нажать
 * «Далее», - в самом календаре их держит промпт.
 */
export const browserGrant = (
  source: Extract<AiSource, { kind: 'ai-browser' }>,
  serverName: string,
  signIn: { entry: SignInEntry; pin: Omit<PinnedSignIn, 'entries'> } | null,
): LaunchGrant => {
  const clicks = source.allowClicks || signIn !== null
  const hosts = [
    new URL(source.url).hostname,
    ...(signIn?.entry.urls.flatMap((url) => hostOfUrl(url) ?? []) ?? []),
  ]

  return {
    tools: new Map([
      [
        serverName,
        [
          ...BROWSER_TOOLS,
          ...(clicks ? BROWSER_CLICK_TOOLS : []),
          ...(signIn ? BROWSER_SIGN_IN_TOOLS : []),
        ],
      ],
    ]),
    pin: {
      browserProfile: source.profile,
      hosts: [...new Set(hosts)],
      signIn: signIn && { ...signIn.pin, entries: [signIn.entry.id] },
    },
  }
}

/** Допуск чтения по экрану: только Computer и его чтение с листанием, без набора. */
export const screenGrant = (serverName: string): LaunchGrant => ({
  tools: new Map([[serverName, SCREEN_TOOLS]]),
  pin: { browserProfile: null, hosts: [] },
})
