import type { TrackerDueWire, CalendarSourceWire } from './planning-wire-types'

/**
 * Ответы правки трекера и календаря (ADR 0259). Адреса ICS и страниц с ключом целиком телефон не
 * получает: у ICS - только хост.
 */

/**
 * Итог правки доски: created - id новой карточки или комментария; repeated - повторяющаяся
 * карточка отмечена сделанной и переехала на этот срок.
 */
export type TrackerAppliedWire = { created: string | null; repeated: TrackerDueWire | null }

/** Карточки ушли в очередь: в какую и сколько. */
export type TrackerSentWire = { queueId: string; sent: number }

/** Источник с полями формы: не своего вида - пустые. */
export type CalendarSourceFormWire = CalendarSourceWire & {
  visible: boolean
  inOverlaps: boolean
  /** Адрес ICS без секрета - только хост, для подписи. */
  urlMask: string
  connectorId: string
  calendarIds: string[]
  profile: string
  url: string
  instructions: string
  allowClicks: boolean
  signIn: string | null
  app: string
  weeksAhead: number
  /** Сколько встреч прочитано; идёт ли чтение - в phase. */
  count: number
}

/** Из чего форма выбирает: подключения своими именами, у Google - и календари аккаунта. */
export type CalendarOptionsWire = {
  google: {
    connectorId: string
    label: string
    /** Пусто - аккаунт не ответил: источник читает основной календарь. */
    calendars: { id: string; name: string; primary: boolean }[]
  }[]
  browsers: { connectorId: string; label: string; profiles: { id: string; label: string }[] }[]
  screens: { connectorId: string; label: string }[]
  /** Общие записи входа хранилища: именем, без значений. */
  signIns: { id: string; title: string }[]
}

export type CalendarSourcesWire = {
  sources: CalendarSourceFormWire[]
  options: CalendarOptionsWire
  /** Хранилище ключей доступно: без него ссылку ICS не сохранить. */
  vault: boolean
}
