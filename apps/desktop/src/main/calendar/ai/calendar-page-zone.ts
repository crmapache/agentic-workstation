import { isTimeZone, offsetMinutesAt } from '@shared/zone-time'

import { WINDOWS_ZONES } from '../sources/windows-zones.constants'

/** Что известно о поясе календаря, кроме слов страницы. */
export type ZoneHints = {
  /** Пояс, заданный человеком у источника: он главнее всего, что скажет страница. */
  fixed: string | null
  /** Пояс прошлого чтения. */
  known: string | null
  /** Пояс этого компьютера. */
  machine: string
}

/** «GMT-06», «UTC-06:00», «(UTC-06:00) Central America», «-06:00», «GMT» - смещением. */
const OFFSET = /^(?:\(?(?:UTC|GMT)\s*([+\-−]\d{1,2})?(?::?(\d{2}))?\b|([+\-−]\d{1,2}):?(\d{2})$)/i

/** Смещение словами страницы - в минуты; это не смещение - null. */
const offsetOf = (shown: string): number | null => {
  const match = OFFSET.exec(shown)

  if (!match) return null

  const hours = (match[1] ?? match[3] ?? '0').replace('−', '-')
  const sign = hours.startsWith('-') ? -1 : 1

  return sign * (Math.abs(Number(hours)) * 60 + Number(match[2] ?? match[4] ?? 0))
}

/** Пояс с постоянным смещением: «-06:00» - такое имя Intl понимает. */
const fixedOffset = (minutes: number): string => {
  const size = Math.abs(minutes)
  const pad = (value: number) => String(value).padStart(2, '0')

  return minutes === 0
    ? 'UTC'
    : `${minutes < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}:${pad(size % 60)}`
}

/**
 * В каком поясе часы календаря, который прочитал ИИ (ADR 0293). Страница часто говорит о нём
 * половину: Google пишет над часами «GMT-06», Outlook не пишет ничего. Пояс компьютера тут не ответ:
 * после перелёта страница стоит по-старому, и встречи съехали бы все разом. Поэтому: слово человека;
 * имя со страницы; смещение - тем из прошлого пояса и пояса компьютера, у кого оно сейчас такое же, а нет
 * таких - самим смещением; страница молчит - прошлый пояс, а его нет - пояс компьютера. Непонятное
 * имя - null: ответ не принят.
 */
export const pageZone = (
  shown: string | null,
  { fixed, known, machine }: ZoneHints,
  at: number,
): string | null => {
  if (fixed) return fixed

  const name = shown?.trim() ?? ''

  if (!name) return known ?? machine

  const offset = offsetOf(name)

  if (offset !== null) {
    const same = [known, machine].find((zone) => zone && offsetMinutesAt(at, zone) === offset)

    return same ?? fixedOffset(offset)
  }

  return isTimeZone(name) ? name : (WINDOWS_ZONES[name] ?? null)
}
