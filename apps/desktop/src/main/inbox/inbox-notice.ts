import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'

import type { InboxTone, InboxLevel, InboxAction, InboxRunTarget } from '@shared/inbox'
import { DAY_MS, MINUTE_MS } from '@shared/time-units'
import { cardLink } from '@shared/tracker-link'

import { isCardReference, isArtifactReference } from './inbox-cards'
import { action } from './inbox-items'

/**
 * Уведомление от ИИ (инструмент notify коннектора уведомлений): проверка того, что прислала
 * модель, - заголовок, текст, кнопки и время напоминания. Ошибка - текстом для модели: она
 * поправит вызов.
 */

export class NoticeError extends Error {}

export const TITLE_MAX = 120
export const BODY_MAX = 4_000
export const LABEL_MAX = 40
export const ACTIONS_MAX = 4

/** Дальше года напоминание - уже не напоминание, а забытая запись. */
const AHEAD_MAX_MS = 366 * DAY_MS

/** Чуть в прошлом - это «сейчас»: модель считает минуты, пока пишет вызов. */
const PAST_SLACK_MS = 2 * MINUTE_MS

/**
 * Кнопка от модели. run (ADR 0243) - task (задание этого проекта, value - слова, которые нажатие
 * понесёт к заданию) или card (карточка трекера: в очередь её сценария).
 */
export type NoticeButton = {
  label: string
  type: 'reply' | 'open' | 'dismiss' | 'run'
  value: string
  task: string
  card: string
}

/**
 * Чем проверить цели кнопок run и open у проекта уведомления: задание этого проекта есть, карточка
 * на его доске есть (id по ссылке, номеру или id; null - нет).
 */
export type NoticeTargets = {
  task: (taskId: string) => boolean
  card: (reference: string) => string | null
}

export type Notice = {
  title: string
  body: string
  tone: InboxTone
  /** 0 - сейчас. */
  deliverAt: number
  actions: InboxAction[]
  key: string
  quiet: boolean
}

const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/

/** Местное время из частей; NaN - такого дня или часа нет (30 февраля, 24:00). */
const localMoment = (parts: RegExpExecArray): number => {
  const [year, month, day, hour, minute, second] = parts.slice(1).map((part) => Number(part ?? 0))
  const moment = new Date(year ?? 0, (month ?? 1) - 1, day, hour, minute, second)
  const same =
    moment.getFullYear() === year &&
    moment.getMonth() === (month ?? 1) - 1 &&
    moment.getDate() === day &&
    moment.getHours() === hour &&
    moment.getMinutes() === minute

  return same ? moment.getTime() : Number.NaN
}

/**
 * Время напоминания: ISO 8601. Без пояса - местное время машины человека (так его и называют:
 * «завтра в 10»); с поясом или Z - как сказано. Пусто - сейчас (0).
 */
export const parseWhen = (value: string, now: number): number => {
  const said = value.trim()

  if (!said) return 0

  const local = LOCAL_TIME.exec(said)
  // Только дата без времени - не время: Date.parse прочёл бы её полночью UTC, то есть вечером
  // накануне в поясе человека. И часы со смещением обязательны - иначе это местное время выше.
  const zoned = /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(said)
  const moment = local ? localMoment(local) : zoned ? Date.parse(said) : Number.NaN

  if (!Number.isFinite(moment)) {
    throw new NoticeError(
      `"at" must be ISO 8601 time like 2026-12-01T09:00 (local) - got "${said}"`,
    )
  }

  if (moment < now - PAST_SLACK_MS) throw new NoticeError('"at" is in the past')
  if (moment > now + AHEAD_MAX_MS) throw new NoticeError('"at" is more than a year ahead')

  return moment <= now ? 0 : moment
}

/**
 * Что открыть: адрес сайта, артефакт IDE (`aw://artifact/<id>`), карточку трекера (ссылка `aw://tracker/card/<id>` или номер `#412` -
 * окном карточки, ADR 0243) или путь на машине (~ - домашняя папка).
 */
const openTarget = (value: string, targets: NoticeTargets): string => {
  const said = value.trim()

  if (isCardReference(said)) {
    const cardId = targets.card(said)

    if (!cardId) throw new NoticeError(`no tracker card ${said} on the board of this project`)

    return cardLink(cardId)
  }

  if (isArtifactReference(said)) return said

  if (/^https?:\/\//i.test(said)) {
    try {
      return new URL(said).toString()
    } catch {
      throw new NoticeError(`"${said}" is not a valid link`)
    }
  }

  const path =
    said === '~' ? homedir() : said.startsWith('~/') ? join(homedir(), said.slice(2)) : said

  if (!isAbsolute(path)) {
    throw new NoticeError(
      'an "open" button needs an http(s) link, a tracker card (aw://tracker/card/<id> or #412), an artifact (aw://artifact/<id>) or an absolute path in "value"',
    )
  }

  return path
}

const oneLine = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max)

/** Цель кнопки run: задание этого проекта со словами или карточка его доски. */
const runTarget = (button: NoticeButton, targets: NoticeTargets): InboxRunTarget => {
  const task = button.task.trim()
  const card = button.card.trim()

  if (Boolean(task) === Boolean(card)) {
    throw new NoticeError('a "run" button needs either "task_id" or "card", not both')
  }

  if (task) {
    if (!targets.task(task)) {
      throw new NoticeError(`no task ${task} in this project: list_tasks shows the tasks`)
    }

    return { kind: 'task', taskId: task, text: button.value.trim().slice(0, 4000) }
  }

  const cardId = targets.card(card)

  if (!cardId) throw new NoticeError(`no tracker card ${card} on the board of this project`)

  return { kind: 'card', cardId }
}

/**
 * Кнопки уведомления. reply доступен только разговору, которому есть куда вернуть нажатие
 * (прогон задания, вкладка панели): иначе модель ждала бы ответа, который не придёт. run от
 * разговора не зависит (ADR 0243): его цель проверяется сразу - кнопка без цели не встаёт.
 */
export const buttonsOf = (
  buttons: readonly NoticeButton[],
  canReply: boolean,
  targets: NoticeTargets,
): InboxAction[] => {
  if (buttons.length > ACTIONS_MAX) throw new NoticeError(`at most ${ACTIONS_MAX} buttons`)

  return buttons.map((button, index) => {
    const label = oneLine(button.label, LABEL_MAX)

    if (!label) throw new NoticeError('every button needs a label')

    if (button.type === 'reply' && !canReply) {
      throw new NoticeError(
        'reply buttons work only in chats and scheduled task runs of the IDE; use run, open or dismiss here',
      )
    }

    const base = { id: `b${index}`, label, primary: index === 0 }

    if (button.type === 'run') return action('run', { ...base, run: runTarget(button, targets) })

    return action(button.type, {
      ...base,
      value:
        button.type === 'open'
          ? openTarget(button.value, targets)
          : button.value.trim().slice(0, 2000),
    })
  })
}

export const KEY_MAX = 200

export const noticeOf = (
  input: {
    title: string
    body: string
    level: InboxLevel
    at: string
    buttons: NoticeButton[]
    key: string
  },
  canReply: boolean,
  targets: NoticeTargets,
  now: number,
): Notice => {
  const title = oneLine(input.title, TITLE_MAX)

  if (!title) throw new NoticeError('"title" is required')

  return {
    title,
    body: input.body.trim().slice(0, BODY_MAX),
    tone: input.level === 'attention' ? 'attention' : 'info',
    deliverAt: parseWhen(input.at, now),
    actions: buttonsOf(input.buttons, canReply, targets),
    key: oneLine(input.key, KEY_MAX),
    quiet: input.level === 'quiet',
  }
}
