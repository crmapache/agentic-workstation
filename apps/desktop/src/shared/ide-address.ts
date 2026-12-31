import { artifactIdOf, ARTIFACT_LINK } from './artifact-link'
import { MEETING_LINK, meetingKeyOf } from './meeting-link'
import { noticeIdOf, NOTIFICATION_LINK } from './notice-link'
import { cardIdOf, groupIdOf, TRACKER_CARD_LINK, TRACKER_GROUP_LINK } from './tracker-link'

/**
 * Адреса IDE в тексте чата (ADR 0317): `aw://…` артефакта, карточки и колонки трекера, встречи и
 * уведомления. Их заводили для моделей, а в чате они - ссылки для человека.
 */

export type IdeAddressKind = 'artifact' | 'card' | 'group' | 'meeting' | 'notice'

/** Куда ведёт адрес: вид предмета и его id (у встречи - ключ события). */
export type IdeAddress = { kind: IdeAddressKind; id: string }

/** Полный id: пример из справки (`aw://artifact/<id>`) и оборванный адрес ссылкой не становятся. */
const UUID = '[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}'

const END = '(?![\\w-])'

/** Знаки ключа встречи в кодировке адреса; части ключа (источник, событие, повтор) делит «|» - %7C. */
const KEY = "[\\w%.!~*'()-]"

const FORMS: Record<IdeAddressKind, { pattern: string; idOf: (address: string) => string }> = {
  artifact: {
    pattern: `${ARTIFACT_LINK}${UUID}(?:/comments/[\\w-]+)?${END}`,
    idOf: artifactIdOf,
  },
  card: { pattern: `${TRACKER_CARD_LINK}${UUID}${END}`, idOf: cardIdOf },
  // День недельного листа - id листа и дата (tracker-days.ts).
  group: {
    pattern: `${TRACKER_GROUP_LINK}${UUID}(?:_(?:\\d{4}-\\d{2}-\\d{2}|none))?${END}`,
    idOf: groupIdOf,
  },
  // Точка в конце - знак фразы: ключ кончается чертой или повтором, а не знаком.
  meeting: { pattern: `${MEETING_LINK}${KEY}+%7C(?:${KEY}*[\\w%~-])?`, idOf: meetingKeyOf },
  notice: { pattern: `${NOTIFICATION_LINK}${UUID}${END}`, idOf: noticeIdOf },
}

const KINDS = Object.keys(FORMS) as IdeAddressKind[]

/** Адрес внутри текста (источник выражения): знаки фразы вокруг - не его часть. */
export const IDE_ADDRESS = KINDS.map((kind) => FORMS[kind].pattern).join('|')

const WHOLE = KINDS.map((kind) => ({
  kind,
  form: new RegExp(`^(?:${FORMS[kind].pattern})$`),
  idOf: FORMS[kind].idOf,
}))

/** Адрес, если всё написанное - он (код в бэктиках, адрес ссылки Markdown); иначе null. */
export const ideAddressOf = (text: string): IdeAddress | null => {
  const written = text.trim()
  const found = WHOLE.find(({ form }) => form.test(written))

  return found ? { kind: found.kind, id: found.idOf(written) } : null
}

const LAST_ADDRESS = /aw:\/\/\S*$/

/**
 * Адрес на самом конце сообщения, которое ещё печатается: за ним могут прийти знаки того же адреса.
 * Пусто - сообщение кончается не адресом.
 */
export const unfinishedAddress = (message: string): string => LAST_ADDRESS.exec(message)?.[0] ?? ''
