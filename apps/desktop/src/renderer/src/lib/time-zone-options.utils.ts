import { foldWord } from '@shared/claude-search-words'

import { MAJOR_ZONES, NAMED_ZONES, ZONE_OPTIONS_MAX } from './time-zone-options.constants'
import type { ZoneChoice, TimeZoneOption } from './time-zone-options.types'
import { shortOf, gmtLabel, zoneCity, clockName, clockShort, clockTitle } from './time-zones.utils'

const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/** Зима и лето: у часов с переводом стрелок сокращений два, EST и EDT. */
const SEASONS = [Date.UTC(2026, 0, 15), Date.UTC(2026, 6, 15)]

const wordsOf = (text: string): string[] =>
  text
    .split(/[\s,/_()]+/)
    .filter(Boolean)
    .map(foldWord)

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

/** Чем пояс называют: имя, сокращения (обычное время раньше летнего) и слова поиска. */
type ZoneClock = { title: string; shorts: string[]; words: string }

const clockOf = (timeZone: string, now: number): ZoneClock => {
  const title = clockTitle(timeZone)
  const gmt = gmtLabel(now, timeZone)
  const seasons = SEASONS.map((ms) => ({ ms, long: clockName(ms, timeZone, 'long') }))
  // В южном полушарии январь - летнее время, а называют пояс по обычному.
  const isSouth = /Summer|Daylight/.test(seasons[0]?.long ?? '')
  const shorts = (isSouth ? seasons.toReversed() : seasons)
    .map(({ ms, long }) => shortOf(long, ms, timeZone))
    .filter(Boolean)
  const longs = seasons.map(({ long }) => long)

  return {
    title,
    shorts: [...new Set(shorts)],
    words: [title, ...longs, ...shorts, gmt, gmt.replace('GMT', 'UTC')].join(' '),
  }
}

const optionOf = (
  option: Omit<TimeZoneOption, 'words' | 'isMajor'>,
  words: string,
): TimeZoneOption => ({
  ...option,
  isMajor: MAJOR_ZONES[option.timeZone] !== undefined,
  words: [...new Set(wordsOf(words))],
})

/** Сам пояс строкой: «Central Time», под ним «CST / CDT · Chicago». Находится и как «CT». */
const namedOption = (timeZone: string, { title, shorts, words }: ZoneClock, now: number) =>
  optionOf(
    {
      kind: 'clock',
      timeZone,
      label: title,
      note: [shorts.join(' / '), timeZone === 'UTC' ? '' : zoneCity(timeZone)]
        .filter(Boolean)
        .join(' · '),
    },
    `${words} ${clockName(now, timeZone, 'shortGeneric')}`,
  )

/**
 * Сначала сами пояса в порядке NAMED_ZONES, за ними города. Город находится и по стране, и по имени
 * своих часов: «CST» - это ещё и Коста-Рика с Мехико.
 */
const readOptions = (now: number): TimeZoneOption[] => {
  const countries = zoneCountries()
  const zones = ['UTC', ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC')]
  const clocks = new Map(zones.map((zone) => [zone, clockOf(zone, now)]))

  return [
    ...NAMED_ZONES.flatMap((timeZone) => {
      const clock = clocks.get(timeZone)

      return clock ? [namedOption(timeZone, clock, now)] : []
    }),
    ...zones.map((timeZone) => {
      const label = zoneCity(timeZone)
      const country = countries.get(timeZone) ?? ''
      const extra = MAJOR_ZONES[timeZone] ?? ''
      const words = clocks.get(timeZone)?.words ?? ''

      return optionOf(
        { kind: 'city', timeZone, label, note: country },
        [label, country, timeZone, words, extra].join(' '),
      )
    }),
  ]
}

let options: TimeZoneOption[] | null = null

/** Все пояса мира. Собираются один раз и только когда открыли выбор: пара тысяч обращений к Intl. */
export const timeZoneOptions = (): readonly TimeZoneOption[] =>
  (options ??= readOptions(Date.now()))

/**
 * Насколько строка подошла: 0 - имя начинается с запроса или это само сокращение пояса («IST» - Индия, а
 * не Istanbul), 1 - слова целиком, 2 - начала слов.
 */
const rankOf = (
  option: TimeZoneOption,
  query: string,
  tokens: readonly string[],
): number | null => {
  if (!tokens.every((token) => option.words.some((word) => word.startsWith(token)))) return null
  if (foldWord(option.label).startsWith(query)) return 0

  const isWhole = tokens.every((token) => option.words.includes(token))

  if (!isWhole) return 2

  return option.kind === 'clock' ? 0 : 1
}

/** Среди равных: пояса раньше городов и по своему порядку, города - большие первыми, потом по имени. */
const byOrder = (left: TimeZoneOption, right: TimeZoneOption): number => {
  if (left.kind !== right.kind) return left.kind === 'clock' ? -1 : 1
  if (left.kind === 'clock')
    return NAMED_ZONES.indexOf(left.timeZone) - NAMED_ZONES.indexOf(right.timeZone)

  return Number(right.isMajor) - Number(left.isMajor) || left.label.localeCompare(right.label)
}

/** Один пояс - одна строка: город, чей пояс уже стоит выше своим именем, не повторяется. */
const once = (found: readonly TimeZoneOption[]): TimeZoneOption[] => [
  ...found
    .reduce(
      (seen, option) => (seen.has(option.timeZone) ? seen : seen.set(option.timeZone, option)),
      new Map<string, TimeZoneOption>(),
    )
    .values(),
]

/**
 * Поиск пояса по тому, как его называют («Central», CST, ET, GMT-6), по городу и стране. Пустой запрос -
 * главные пояса и большие города.
 */
export const findTimeZones = (
  all: readonly TimeZoneOption[],
  query: string,
): readonly TimeZoneOption[] => {
  const tokens = wordsOf(query)

  if (tokens.length === 0) return once(all.filter((option) => option.isMajor).toSorted(byOrder))

  const folded = foldWord(query.trim())
  const ranked = all
    .flatMap((option) => {
      const rank = rankOf(option, folded, tokens)

      return rank === null ? [] : [{ option, rank }]
    })
    .sort((left, right) => left.rank - right.rank || byOrder(left.option, right.option))

  return once(ranked.map(({ option }) => option)).slice(0, ZONE_OPTIONS_MAX)
}

/** Строка выбора: имя, под ним пояснение, у города - ещё и сокращение, и смещение на сейчас. */
export const zoneChoice = (option: TimeZoneOption, now: number): ZoneChoice => ({
  value: option.timeZone,
  label: option.label,
  description: [
    option.note,
    option.kind === 'city' ? clockShort(now, option.timeZone) : '',
    gmtLabel(now, option.timeZone),
  ]
    .filter((part, at, parts) => part && parts.indexOf(part) === at)
    .join(' · '),
})
