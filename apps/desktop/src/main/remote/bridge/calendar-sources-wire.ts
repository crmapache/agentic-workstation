import type { CalendarSourceView, CalendarSourceDraft } from '@shared/calendar'
import { parseSourceDraft } from '@shared/calendar-parse'
import type { Connector } from '@shared/connectors'

import type { CalendarSourceEdit } from '@agentic-workstation/remote-protocol/planning-edit-commands'
import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

/**
 * Источники календаря для формы телефона (ADR 0259). Полной ссылки ICS здесь нет - только хост:
 * она секрет и живёт в хранилище календаря. Адрес страницы и указания ИИ-источника едут: без них
 * форму не поправить, а прочитать встречи по ним может только IDE.
 */

const NO_FORM = {
  urlMask: '',
  connectorId: '',
  calendarIds: [] as string[],
  profile: '',
  url: '',
  instructions: '',
  allowClicks: false,
  signIn: null,
  app: '',
  weeksAhead: 0,
}

/** Источник с полями формы своего вида; не своего вида - пустые. */
export const sourceFormWire = (source: CalendarSourceView): CalendarSourceFormWire => {
  const base = {
    ...NO_FORM,
    id: source.id,
    name: source.name,
    color: source.color,
    kind: source.kind,
    phase: source.sync.phase,
    lastOkAt: source.sync.lastOkAt,
    failure: source.sync.failure,
    visible: source.visible,
    inOverlaps: source.inOverlaps,
    count: source.sync.count,
  }

  switch (source.kind) {
    case 'google':
      return { ...base, connectorId: source.connectorId, calendarIds: [...source.calendarIds] }
    case 'ics':
      return { ...base, urlMask: source.urlMask }
    case 'ai-browser':
      return {
        ...base,
        connectorId: source.connectorId,
        profile: source.profile,
        url: source.url,
        instructions: source.instructions,
        allowClicks: source.allowClicks,
        signIn: source.signIn,
        weeksAhead: source.weeksAhead,
      }
    case 'ai-screen':
      return {
        ...base,
        connectorId: source.connectorId,
        app: source.app,
        instructions: source.instructions,
        weeksAhead: source.weeksAhead,
      }
  }
}

/** Подпись подключения: чей вход, иначе своя подпись, иначе имя сервера - как выбор окна. */
const labelOf = (connector: Connector): string =>
  connector.account || connector.label || connector.serverName

/** Календари аккаунта Google: пусто - аккаунт не ответил, источник читает основной. */
export type GoogleCalendarList = { id: string; name: string; primary: boolean }[]

/** Из чего форма выбирает: подключения своих видов, профили Chrome, записи входа именами. */
export const optionsWire = (input: {
  connectors: readonly Connector[]
  calendarsOf: (connectorId: string) => GoogleCalendarList
  profiles: readonly string[]
  signIns: readonly { id: string; title: string }[]
}): CalendarOptionsWire => {
  const ofKind = (kind: Connector['kind']) =>
    input.connectors.filter((connector) => connector.kind === kind)
  const profiles = input.profiles.map((name) => ({ id: name, label: name }))

  return {
    google: ofKind('calendar').map((connector) => ({
      connectorId: connector.id,
      label: labelOf(connector),
      calendars: input.calendarsOf(connector.id),
    })),
    browsers: ofKind('browser').map((connector) => ({
      connectorId: connector.id,
      label: labelOf(connector),
      profiles,
    })),
    screens: ofKind('computer').map((connector) => ({
      connectorId: connector.id,
      label: labelOf(connector),
    })),
    signIns: input.signIns.map(({ id, title }) => ({ id, title })),
  }
}

/**
 * Источник из формы телефона - черновиком окна, той же проверкой (parseSourceDraft): адрес только
 * http(s), имя не пустое. Чем ИИ читает источник, пояс календаря и запасной путь по экрану телефон не
 * меняет: у правки - прежние, у нового - как у формы окна по умолчанию. null - форма не годится.
 */
export const draftOfEdit = (
  edit: CalendarSourceEdit,
  previous: CalendarSourceView | null,
): CalendarSourceDraft | null => {
  const ai = previous && 'ai' in previous ? previous.ai : undefined
  const timeZone = previous && 'timeZone' in previous ? previous.timeZone : null
  const screen = previous?.kind === 'ai-browser' ? previous.screen : null

  return parseSourceDraft({
    ...edit,
    ...(edit.kind === 'ai-browser' || edit.kind === 'ai-screen' ? { ai, timeZone } : {}),
    ...(edit.kind === 'ai-browser' ? { screen } : {}),
  })
}
