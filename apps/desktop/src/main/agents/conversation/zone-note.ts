import { offsetAt } from '@shared/zone-time'

import { settledTimeZone } from '../../time-zone/settled-zone'

/**
 * Скрытая пометка к сообщению человека: его компьютер в другом поясе, чем назвала сессии IDE
 * (ADR 0132, 0293). Пояс едет в указания один раз, при подъёме, а разговор живёт днями - после
 * перелёта модель писала бы время по-старому. Пометка - одна на смену, у команды «/» её нет: ждёт
 * обычного сообщения. Тег <system-reminder> лента, имя вкладки и поиск вырезают сами.
 */

const OPENING = '<system-reminder>\nTime zone:'
const NOTE = /\s*<system-reminder>\nTime zone:[\s\S]*?<\/system-reminder>/g

export const zoneNote = (zone: string, was: string, now: Date = new Date()): string =>
  `${OPENING} the computer of the user is now in ${zone} (UTC${offsetAt(now, zone)} now); it was in ${was} before. From now on show every date and time in ${zone}. Times named earlier in this chat were in ${was}.\n</system-reminder>`

/** Пометка ли это - блок целиком, а не слова человека о ней. */
export const isZoneNote = (text: string): boolean => text.startsWith(OPENING)

/** Слова без пометки - у провайдера, которому сообщение уходит одним текстом. */
export const withoutZoneNote = (text: string): string => text.replace(NOTE, '')

/** Какой пояс знает живая сессия: её подняли с ним в указаниях, новая сессия начинает заново. */
const told = new WeakMap<object, string>()

/**
 * Пометка к этому сообщению; пояс тот же, что знает сессия, - пусто. Сессию поднимает первое сообщение,
 * поэтому пояс, с которым она поднята, - тот, что при нём.
 */
export const takeZoneNote = (session: object): string => {
  const zone = settledTimeZone()
  const was = told.get(session)

  told.set(session, zone)

  return was !== undefined && was !== zone ? zoneNote(zone, was) : ''
}
