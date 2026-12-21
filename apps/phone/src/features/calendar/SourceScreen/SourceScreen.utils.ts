import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

import type { SourceForm, SourceKind, SourceProblem } from './SourceScreen.types'
import { SOURCE_KINDS } from './SourceScreen.types'

export type SourceEdit = CommandArgs<'calendar.saveSource'>['source']

/** Цветов календаря - шесть токенов `--color-calendar-N`. */
export const SOURCE_COLORS = [0, 1, 2, 3, 4, 5] as const

/** Недель вперёд, которые читает ИИ: столько же, сколько даёт форма окна. */
export const WEEKS = [1, 2, 3, 4, 6, 8] as const

const WEEKS_DEFAULT = 2

const kindOf = (value: string): SourceKind =>
  SOURCE_KINDS.find((kind) => kind === value) ?? 'google'

/** Подключения, которыми читается вид источника. */
export const connectorsOf = (options: CalendarOptionsWire, kind: SourceKind) =>
  kind === 'google'
    ? options.google
    : kind === 'ai-browser'
      ? options.browsers
      : kind === 'ai-screen'
        ? options.screens
        : []

/** Цвет нового источника - самый редкий среди уже заведённых, как у окна. */
export const freeColor = (sources: readonly CalendarSourceFormWire[]): number =>
  [...SOURCE_COLORS].sort(
    (a, b) =>
      sources.filter((one) => one.color === a).length -
      sources.filter((one) => one.color === b).length,
  )[0] ?? 0

/** Форма из источника; новый - Google с единственным аккаунтом, если он один. */
export const formOf = (
  source: CalendarSourceFormWire | null,
  options: CalendarOptionsWire,
  sources: readonly CalendarSourceFormWire[],
): SourceForm => ({
  kind: kindOf(source?.kind ?? 'google'),
  name: source?.name ?? '',
  color: source?.color ?? freeColor(sources),
  visible: source?.visible ?? true,
  inOverlaps: source?.inOverlaps ?? true,
  connectorId: source ? source.connectorId : (options.google[0]?.connectorId ?? ''),
  calendarIds: source?.calendarIds ?? [],
  url: source?.kind === 'ai-browser' ? source.url : '',
  profile: source?.profile ?? '',
  instructions: source?.instructions ?? '',
  // Новому - с кликами: без них ИИ не откроет встречу и не возьмёт звонок и людей (ADR 0116).
  allowClicks: source ? source.allowClicks : true,
  signIn: source?.signIn ?? '',
  app: source?.app ?? '',
  weeksAhead: source?.weeksAhead || WEEKS_DEFAULT,
})

/** Новый вид - подключение того вида, если оно одно; остальное в форме остаётся. */
export const withKind = (form: SourceForm, kind: SourceKind, options: CalendarOptionsWire) => {
  const [only, second] = connectorsOf(options, kind)

  return {
    ...form,
    kind,
    connectorId: only && !second ? only.connectorId : '',
    calendarIds: [],
    url: '',
  }
}

/** Чего не хватает; всё есть - null. editing - у ICS ссылку можно оставить прежней. */
export const problemOf = (form: SourceForm, editing: boolean): SourceProblem | null => {
  if (!form.name.trim()) return 'name'
  if (form.kind !== 'ics' && !form.connectorId) return 'connector'
  if ((form.kind === 'ics' && !editing) || form.kind === 'ai-browser') {
    if (!form.url.trim()) return 'url'
  }
  if (form.kind === 'ai-browser' && !form.profile) return 'profile'
  if (form.kind === 'ai-screen' && !form.app.trim()) return 'app'

  return null
}

/** Источник для IDE: только поля выбранного вида. */
export const editOf = (form: SourceForm, id: string | null): SourceEdit => {
  const base = {
    id,
    name: form.name.trim(),
    color: form.color,
    visible: form.visible,
    inOverlaps: form.inOverlaps,
  }

  switch (form.kind) {
    case 'google':
      return {
        ...base,
        kind: 'google',
        connectorId: form.connectorId,
        calendarIds: form.calendarIds,
      }
    case 'ics':
      return { ...base, kind: 'ics', url: form.url.trim() }
    case 'ai-browser':
      return {
        ...base,
        kind: 'ai-browser',
        connectorId: form.connectorId,
        profile: form.profile,
        url: form.url.trim(),
        instructions: form.instructions.trim(),
        allowClicks: form.allowClicks,
        signIn: form.signIn || null,
        weeksAhead: form.weeksAhead,
      }
    case 'ai-screen':
      return {
        ...base,
        kind: 'ai-screen',
        connectorId: form.connectorId,
        app: form.app.trim(),
        instructions: form.instructions.trim(),
        weeksAhead: form.weeksAhead,
      }
  }
}
