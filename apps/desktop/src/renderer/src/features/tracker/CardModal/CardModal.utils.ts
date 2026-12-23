import type { Scenario } from '@shared/scenarios'
import type { TrackerCard, TrackerRepeat, TrackerScenario } from '@shared/tracker'
import { TRACKER_REPEAT_MAX } from '@shared/tracker'
import { defaultInputValue } from '@shared/tracker-text'

import { WORK_WEEK, REPEAT_PRESETS } from '../tracker.constants'
import type { RepeatPreset } from '../tracker.types'
import { startWeekday } from '../tracker.utils'
import type { CardForm, CardStatus, DescriptionBlock, DescriptionPiece } from './CardModal.types'

/**
 * Привязка к выбранному сценарию: поля - его объявленные, значение поля с тем же именем
 * сохраняется, новое поле получает значение по умолчанию (первое - вся карточка).
 */
export const bindScenario = (
  scenario: Scenario,
  previous: TrackerScenario | null,
): TrackerScenario => ({
  scenarioId: scenario.id,
  scope: scenario.scope,
  provider: previous?.provider ?? null,
  inputs: Object.fromEntries(
    scenario.inputs
      .filter((input) => input.name.trim())
      .map((input, index) => [
        input.name,
        previous?.inputs[input.name] ?? defaultInputValue(index),
      ]),
  ),
})

/** Объявленные поля сценария привязки - в порядке вопросов сценария. */
export const inputsOf = (scenario: Scenario | null) =>
  (scenario?.inputs ?? []).filter((input) => input.name.trim())

/** Поля, отличные от снимка открытия; срок и сценарий сравниваются по содержимому. */
export const changedFields = (opened: CardForm, now: CardForm): Partial<CardForm> =>
  Object.fromEntries(
    (Object.keys(now) as (keyof CardForm)[]).flatMap((key) =>
      JSON.stringify(now[key]) === JSON.stringify(opened[key]) ? [] : [[key, now[key]]],
    ),
  )

/** День недели начала правила - день недельного повтора, пока человек не выбрал свои. */
export const startWeekdays = (repeat: TrackerRepeat): number[] => {
  const day = startWeekday(repeat.start)

  return day === null ? [] : [day]
}

/** Правило пресета от дня date (`YYYY-MM-DD`): с него оно и начинается. */
export const presetRepeat = (preset: RepeatPreset, date: string): TrackerRepeat => {
  const rule = { every: 1, weekdays: [], start: date, fromDone: false }

  switch (preset) {
    case 'daily':
      return { ...rule, unit: 'day' }
    case 'weekdays':
      return { ...rule, unit: 'week', weekdays: [...WORK_WEEK] }
    case 'weekly':
      return { ...rule, unit: 'week', weekdays: startWeekdays({ ...rule, unit: 'week' }) }
    case 'monthly':
      return { ...rule, unit: 'month' }
    case 'yearly':
      return { ...rule, unit: 'year' }
  }
}

/** Одно ли правило: начало сравнивается, только где от него зависит день (месяц и год). */
export const sameRepeat = (a: TrackerRepeat, b: TrackerRepeat): boolean =>
  a.every === b.every &&
  a.unit === b.unit &&
  a.fromDone === b.fromDone &&
  a.weekdays.join() === b.weekdays.join() &&
  (a.unit === 'day' || a.unit === 'week' || a.start === b.start)

/**
 * Какой пресет у правила от дня date; null - своё правило. Неделя с одним днём - всегда «Every
 * week on …», какой бы день ни был: правило «каждый понедельник» от ИИ у карточки, заведённой в
 * среду, не превращается в «Custom».
 */
export const presetOf = (repeat: TrackerRepeat, date: string): RepeatPreset | null =>
  repeat.unit === 'week' && repeat.every === 1 && !repeat.fromDone && repeat.weekdays.length === 1
    ? 'weekly'
    : (REPEAT_PRESETS.find((preset) => sameRepeat(repeat, presetRepeat(preset, date))) ?? null)

/** «Каждые N» из поля: целое от 1 до потолка; не число - null. */
export const everyOf = (text: string): number | null => {
  const value = Number(text.trim())

  return Number.isInteger(value) && value >= 1 && value <= TRACKER_REPEAT_MAX ? value : null
}

/**
 * Правило пункта меню повтора: у пункта текущего пресета (kept) - само правило с его началом,
 * иначе выбор «того же» молча переписал бы правило на 31-е числом нынешнего срока; у остальных -
 * от срока.
 */
export const menuRule = (
  preset: RepeatPreset,
  kept: { preset: RepeatPreset; repeat: TrackerRepeat } | null,
  date: string,
): TrackerRepeat => (kept?.preset === preset ? kept.repeat : presetRepeat(preset, date))

/** Что сказать под переключателем запуска в срок: ключ `tracker.autoRun.*`. */
export type AutoRunHint = 'needsDue' | 'failed' | 'done' | 'sent' | 'passed' | 'hint'

/**
 * Подсказка запуска в срок по порядку важности: без срока запускать нечего, прошлый отказ,
 * сделанная карточка не уходит, на этот срок уже уходила, прошедший срок уйдёт сразу, иначе -
 * когда уйдёт.
 */
export const autoRunHint = (state: {
  hasDue: boolean
  failed: boolean
  done: boolean
  sent: boolean
  passed: boolean
}): AutoRunHint =>
  !state.hasDue
    ? 'needsDue'
    : state.failed
      ? 'failed'
      : state.done
        ? 'done'
        : state.sent
          ? 'sent'
          : state.passed
            ? 'passed'
            : 'hint'

/** Статус формы: «сделано» главнее «в работе» - так же читает карточку главный процесс. */
export const statusOf = (form: Pick<CardForm, 'doing' | 'done'>): CardStatus =>
  form.done ? 'done' : form.doing ? 'doing' : 'todo'

/** Поля формы из карточки - снимок, с которого начинается правка. */
export const fieldsOf = (card: TrackerCard): CardForm => ({
  title: card.title,
  subtitle: card.subtitle,
  description: card.description,
  due: card.due,
  repeat: card.repeat,
  priority: card.priority,
  doing: card.doing,
  done: card.done,
  scenario: card.scenario,
  blockedBy: card.blockedBy,
  obstacles: card.obstacles,
  autoRun: card.autoRun,
})

/** Заголовок окна карточки - ключ `tracker.cardModal.*`. */
export const cardModalTitleKey = (state: {
  isNew: boolean
  editing: boolean
}): 'tracker.cardModal.newTask' | 'tracker.cardModal.editing' | 'tracker.cardModal.edit' =>
  state.isNew
    ? 'tracker.cardModal.newTask'
    : state.editing
      ? 'tracker.cardModal.editing'
      : 'tracker.cardModal.edit'

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/
const HEADING = /^\s*#{1,6}\s+(.*)$/
const QUOTE = /^\s*>\s?(.*)$/

/**
 * Описание на чтение блоками: абзацы через пустую строку (переносы внутри остаются), пункты
 * «- », «* », «• » и «1. » - списками, «# » - заголовком, «> » - цитатой (строки подряд - одной;
 * так решение пункта цитирует ответ, ADR 0237). Строка с отступом под пунктом - его
 * продолжение. Описание пишут и человек, и ИИ: это не Markdown целиком, а то, чем такие заметки
 * пишут на деле.
 */
export const descriptionBlocks = (text: string): DescriptionBlock[] => {
  const blocks: DescriptionBlock[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') })

    paragraph = []
  }

  for (const line of text.split('\n')) {
    const heading = HEADING.exec(line)
    const quote = QUOTE.exec(line)
    const bullet = BULLET.exec(line)
    const numbered = bullet ? null : NUMBERED.exec(line)
    const last = blocks.at(-1)

    if (!line.trim()) {
      flush()
    } else if (heading) {
      flush()
      blocks.push({ kind: 'heading', text: heading[1] ?? '' })
    } else if (quote) {
      flush()

      if (last?.kind === 'quote') last.text = `${last.text}\n${quote[1] ?? ''}`
      else blocks.push({ kind: 'quote', text: quote[1] ?? '' })
    } else if (bullet || numbered) {
      const ordered = numbered !== null
      const item = (bullet ? bullet[1] : numbered?.[2]) ?? ''

      flush()

      const list = blocks.at(-1)

      if (list?.kind === 'list' && list.ordered === ordered) list.items.push(item)
      else blocks.push({ kind: 'list', ordered, start: Number(numbered?.[1] ?? 1), items: [item] })
    } else if (paragraph.length === 0 && last?.kind === 'list' && /^\s/.test(line)) {
      last.items[last.items.length - 1] = `${last.items.at(-1) ?? ''}\n${line.trim()}`
    } else {
      paragraph.push(line)
    }
  }

  flush()

  return blocks
}

const INLINE =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'`]+)|`([^`\n]+)`|\*\*([^*\n]+?)\*\*/g

/** Знаки, которыми кончается фраза, а не адрес: «(см. https://site.com).» */
const URL_TAIL = /[.,;:!?»"'\]]$/

/** Адрес без знаков фразы на конце; закрывающая скобка остаётся, если у неё есть пара в адресе. */
const trimUrl = (url: string): string => {
  let end = url.length

  while (end > 0) {
    const head = url.slice(0, end)
    const char = head.charAt(end - 1)
    const unpaired = char === ')' && head.split('(').length <= head.split(')').length - 1

    if (!URL_TAIL.test(char) && !unpaired) break

    end -= 1
  }

  return url.slice(0, end)
}

/**
 * Строка описания кусками: живые адреса сайтов и ссылки с подписью `[текст](адрес)`, `код` и
 * **жирное**; остальное - как есть.
 */
export const descriptionPieces = (text: string): DescriptionPiece[] => {
  const pieces: DescriptionPiece[] = []
  let at = 0
  const plain = (until: number) => {
    if (until > at) pieces.push({ kind: 'text', text: text.slice(at, until) })
  }

  for (const match of text.matchAll(INLINE)) {
    const [whole, label, href, url, code, strong] = match

    plain(match.index)

    if (label && href) {
      pieces.push({ kind: 'link', text: label, href })
      at = match.index + whole.length
    } else if (url) {
      const link = trimUrl(url)

      pieces.push({ kind: 'link', text: link })
      at = match.index + link.length
    } else {
      pieces.push({ kind: code === undefined ? 'strong' : 'code', text: code ?? strong ?? '' })
      at = match.index + whole.length
    }
  }

  plain(text.length)

  return pieces
}
