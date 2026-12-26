import type { CalendarSource } from '@shared/calendar'
import { parseStoredSource } from '@shared/calendar-parse'
import type { CalendarSettings } from '@shared/calendar-settings'
import { isRecord } from '@shared/records'

import type { SettingValue, SettingSource } from '../setting-source'
import { patchOf, fieldsAsValues } from '../setting-source'

type Calendar = {
  sources: () => readonly CalendarSource[]
  settings: () => CalendarSettings
  setSettings: (patch: Partial<CalendarSettings>) => Promise<unknown>
  adopt: (source: CalendarSource) => Promise<void>
  /** Приехавшие, которых человек здесь не захотел: на других компьютерах они остаются. */
  hidden: () => readonly string[]
  drop: (ids: readonly string[]) => Promise<unknown>
}

/** Что у каждого компьютера своё: вход, профиль Chrome, окно на экране, показывать ли на сетке. */
const HERE = ['id', 'visible', 'needsSetup', 'connectorId', 'profile', 'screen'] as const

const portable = (source: CalendarSource): Record<string, SettingValue> =>
  Object.fromEntries(Object.entries(source).filter(([name]) => !HERE.some((own) => own === name)))

/** Приехавший источник здесь: своё остаётся своим; нового сначала надо подключить. */
const arrived = (id: string, value: unknown, own: CalendarSource | null): CalendarSource | null => {
  if (!isRecord(value)) return null
  // Другого вида под тем же id не бывает: это битая запись.
  if (own && own.kind !== value['kind']) return null

  return parseStoredSource(
    own
      ? { ...own, ...value, id }
      : {
          connectorId: '',
          profile: '',
          screen: null,
          ...value,
          id,
          visible: true,
          needsSetup: true,
        },
  )
}

/**
 * Источники календаря (ADR 0280): имя, цвет, адрес страницы и слова для ИИ. Событий, ссылок ICS и входов
 * здесь нет - они остаются на своём компьютере.
 */
export const calendarSources = (calendar: Calendar): SettingSource[] => {
  const prefix = 'calendar/source/'
  const settings = 'calendar/settings/'
  const zone = 'look/zone/'
  const FIELDS = [
    'notifyOverlaps',
    'workHours',
    'workDays',
    'workZone',
    'reminders',
    'morningSync',
  ] as const

  return [
    {
      group: 'calendar',
      prefix,
      read: () =>
        Object.fromEntries(
          calendar.sources().map((source) => [`${prefix}${source.id}`, portable(source)]),
        ),
      apply: async (changes) => {
        for (const [name, value] of changes) {
          const id = name.slice(prefix.length)
          const own = calendar.sources().find((source) => source.id === id) ?? null
          const next = value === undefined ? null : arrived(id, value, own)

          if (next) await calendar.adopt(next)
          else if (value === undefined && own) await calendar.drop([id])
        }
      },
      knows: (name) => !calendar.hidden().includes(name.slice(prefix.length)),
      // Неподключённые были источниками аккаунта, а не этого компьютера.
      leave: async () => {
        const arrived = calendar.sources().filter((source) => source.needsSetup)

        await calendar.drop(arrived.map((source) => source.id))
      },
    },
    {
      group: 'calendar',
      prefix: settings,
      read: () => fieldsAsValues(settings, calendar.settings(), FIELDS),
      apply: async (changes) =>
        void (await calendar.setSettings(patchOf(changes, settings, FIELDS))),
    },
    {
      // Пояса - вид окна: по одному, чтобы добавленные на двух компьютерах сложились.
      group: 'look',
      prefix: zone,
      read: () =>
        Object.fromEntries(calendar.settings().timeZones.map((name) => [`${zone}${name}`, true])),
      apply: async (changes) => {
        const zones = new Set(calendar.settings().timeZones)

        for (const [name, value] of changes) {
          if (value === undefined) zones.delete(name.slice(zone.length))
          else zones.add(name.slice(zone.length))
        }
        await calendar.setSettings({ timeZones: [...zones] })
      },
    },
  ]
}
