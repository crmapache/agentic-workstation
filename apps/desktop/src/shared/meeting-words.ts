import type { EventFormat, EventPerson } from './calendar'
import { localFormat } from './local-format'
import { MINUTE_MS } from './time-units'

/**
 * Встреча словами для модели: одни и те же в разборе накладки (ADR 0116) и в чипе встречи
 * (ADR 0258). Человеку на экране час и длительность пишет карточка встречи - своими функциями.
 */

/** Гостей по именам в тексте для модели - не больше: дальше хватит числа. */
const GUESTS_LISTED = 12

const clock = localFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Час для модели - 24-часовой при любой настройке окна. */
export const clockWords = (ms: number): string => clock.format(ms)

export const durationWords = (ms: number): string => {
  const total = Math.round(ms / MINUTE_MS)
  const rest = total % 60

  return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h${rest ? ` ${rest} min` : ''}`
}

/** Человек встречи: имя, почта и ссылка, что известно. */
export const personWords = ({ name, email, url }: EventPerson): string =>
  [name, email && email !== name ? `<${email}>` : '', url ? `(${url})` : '']
    .filter(Boolean)
    .join(' ')

/** Гости списком, дальше предела - числом; никого - «not listed». */
export const guestsWords = (guests: readonly EventPerson[]): string => {
  const named = guests.slice(0, GUESTS_LISTED).map(personWords).join('; ')
  const more = guests.length - GUESTS_LISTED

  return `${named || 'not listed'}${more > 0 ? `; and ${more} more` : ''}`
}

/** Как проходит встреча: у личной время уходит ещё и на дорогу. */
export const HELD_WORDS: Record<EventFormat, string> = {
  call: 'online or by phone',
  'in-person': 'in person, so getting there and back takes time too',
  unknown: 'not stated',
}
