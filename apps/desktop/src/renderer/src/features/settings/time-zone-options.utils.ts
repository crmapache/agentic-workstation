import { foldWord } from '@shared/claude-search-words'

import { zoneCity } from '../../lib/time-zones.utils'
import type { TimeZoneOption } from './settings.types'
import { MAJOR_ZONES, ZONE_OPTIONS_MAX } from './time-zone-options.constants'

const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/** Зима и лето: у часов с переводом стрелок сокращений два, EST и EDT. */
const SEASONS = [Date.UTC(2026, 0, 15), Date.UTC(2026, 6, 15)]

const wordsOf = (text: string): string[] =>
  text
    .split(/[\s,/_()]+/)
    .filter(Boolean)
    .map(foldWord)

const clockName = (timeZone: string, style: 'short' | 'longGeneric', ms: number): string =>
  new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: style })
    .formatToParts(ms)
    .find((part) => part.type === 'timeZoneName')?.value ?? ''

/**
 * Страна каждого пояса - из данных самого Intl: по всем кодам стран, у которых он знает имя.
 * Упразднённые коды (SU, DD) дают ту же страну, поэтому берётся первая.
 */
const zoneCountries = (): Map<string, string> => {
  const names = new Intl.DisplayNames('en-US', { type: 'region', fallback: 'none' })
  const countries = new Map<string, string>()

  for (const code of ALPHABET.flatMap((first) => ALPHABET.map((second) => first + second))) {
    const country = names.of(code)

    if (!country) continue

    for (const zone of new Intl.Locale(`und-${code}`).getTimeZones() ?? []) {
      if (!countries.has(zone)) countries.set(zone, country)
    }
  }

  return countries
}

const readOptions = (): TimeZoneOption[] => {
  const countries = zoneCountries()

  return ['UTC', ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC')].map(
    (timeZone) => {
      const city = zoneCity(timeZone)
      const country = countries.get(timeZone) ?? ''
      const clock = clockName(timeZone, 'longGeneric', SEASONS[0] ?? 0)
      const short = SEASONS.map((ms) => clockName(timeZone, 'short', ms))
      const major = MAJOR_ZONES[timeZone]
      const text = [city, country, timeZone, clock, ...short, major ?? ''].join(' ')

      return {
        timeZone,
        city,
        country,
        isMajor: major !== undefined,
        words: [...new Set(wordsOf(text))],
      }
    },
  )
}

let options: TimeZoneOption[] | null = null

/** Все пояса мира. Собираются один раз и только когда открыли выбор: четыре сотни обращений к Intl. */
export const timeZoneOptions = (): readonly TimeZoneOption[] => (options ??= readOptions())

const byCity = (left: TimeZoneOption, right: TimeZoneOption): number =>
  left.city.localeCompare(right.city)

/** Насколько пояс подошёл: 0 - город начинается с запроса, 1 - слова целиком, 2 - начала слов. */
const rankOf = (
  option: TimeZoneOption,
  query: string,
  tokens: readonly string[],
): number | null => {
  if (!tokens.every((token) => option.words.some((word) => word.startsWith(token)))) return null
  if (foldWord(option.city).startsWith(query)) return 0

  return tokens.every((token) => option.words.includes(token)) ? 1 : 2
}

/**
 * Поиск пояса по городу, стране, имени часов и сокращению. Пустой запрос - большие города. Среди
 * равных первыми стоят они же, дальше - по имени.
 */
export const findTimeZones = (
  all: readonly TimeZoneOption[],
  query: string,
): readonly TimeZoneOption[] => {
  const tokens = wordsOf(query)

  if (tokens.length === 0) return all.filter((option) => option.isMajor).toSorted(byCity)

  const folded = foldWord(query.trim())

  return all
    .flatMap((option) => {
      const rank = rankOf(option, folded, tokens)

      return rank === null ? [] : [{ option, rank }]
    })
    .sort(
      (left, right) =>
        left.rank - right.rank ||
        Number(right.option.isMajor) - Number(left.option.isMajor) ||
        byCity(left.option, right.option),
    )
    .slice(0, ZONE_OPTIONS_MAX)
    .map(({ option }) => option)
}
