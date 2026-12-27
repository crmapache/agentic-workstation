import type { TrackerDue } from './tracker'
import { dueKey } from './tracker-repeat'

/**
 * Подзадачи карточки (ADR 0296): шаги одной задачи внутри неё - текст, галочка и, если надо, свой
 * день и чего шаг ждёт. Описания, приоритета, комментариев и сценария у подзадачи нет: иначе это
 * карточка в карточке. Правила здесь - одни у главного процесса, окна и телефона: где карточка
 * стоит на неделе, ждёт ли она и что в ней делать дальше.
 */

/**
 * Подзадача. due - её день: когда делать, а у ждущей - когда проверить; null - берёт срок карточки.
 * waits - кого и чего она ждёт словами («ревью Nathan»); пусто - можно делать.
 */
export type TrackerSubtask = {
  id: string
  text: string
  done: boolean
  due: TrackerDue | null
  waits: string
}

export type TrackerSubtaskFields = Omit<TrackerSubtask, 'id'>

/** Новая подзадача: обязателен только текст. */
export type TrackerSubtaskDraft = Partial<TrackerSubtaskFields> & { text: string }

/** Потолки: подзадача - короткая строка, а полсотни шагов - уже не одна задача. */
export const SUBTASK_LIMITS = { count: 50, text: 200, waits: 300 } as const

/**
 * Правки подзадач - по одной, а не списком целиком: доску правят несколько агентов и человек сразу,
 * и чужую отметку чужой список не затирает. subtask.create - пачкой: вставленный список встаёт
 * целиком или не встаёт вовсе. subtask.extract - подзадача становится карточкой рядом со своей;
 * card.absorb - карточка становится подзадачей другой (text - короче заголовка, если тот длинный), а
 * её описание и комментарии уходят в лог той.
 */
export type TrackerSubtaskOp =
  | {
      kind: 'subtask.create'
      cardId: string
      beforeId?: string | null
      items: TrackerSubtaskDraft[]
    }
  | { kind: 'subtask.update'; id: string; fields: Partial<TrackerSubtaskFields> }
  | { kind: 'subtask.move'; id: string; beforeId: string | null }
  | { kind: 'subtask.delete'; id: string }
  | { kind: 'subtask.extract'; id: string }
  | { kind: 'card.absorb'; id: string; intoId: string; text?: string }

/** Что из карточки нужно правилам дня. */
type Timed = { done: boolean; due: TrackerDue | null; subtasks: readonly TrackerSubtask[] }

export const openSubtasks = <T extends Pick<TrackerSubtask, 'done'>>(list: readonly T[]): T[] =>
  list.filter((one) => !one.done)

/** Сколько подзадач сделано и сколько всего: счёт «2/6». */
export const subtaskProgress = (
  list: readonly Pick<TrackerSubtask, 'done'>[],
): { done: number; count: number } => ({
  done: list.length - openSubtasks(list).length,
  count: list.length,
})

/**
 * Держат ли карточку её подзадачи: ждут все неотмеченные. Есть хоть одна, которую можно делать
 * сейчас, - карточка открыта.
 */
export const subtasksHold = (list: readonly TrackerSubtask[]): boolean => {
  const open = openSubtasks(list)

  return open.length > 0 && open.every((one) => one.waits !== '')
}

/**
 * Закроет ли карточку прогон её сценария: неотмеченную, которая ждёт человека, он не сделает, и карточка
 * останется открытой.
 */
export const canRunClose = (list: readonly TrackerSubtask[]): boolean =>
  openSubtasks(list).every((one) => one.waits === '')

const pick = (
  days: readonly (TrackerDue | null)[],
  isBetter: (one: string, best: string) => boolean,
): TrackerDue | null =>
  days.reduce<TrackerDue | null>(
    (best, one) => (one && (!best || isBetter(dueKey(one), dueKey(best))) ? one : best),
    null,
  )

/**
 * День карточки - где она стоит на недельном листе и к какому сроку ждёт человека: ближайший день
 * неотмеченных подзадач, а подзадача без своего дня берёт срок карточки. Сам срок не переписывается
 * (ADR 0237): место считается показом, и снятая галочка возвращает карточку. Неотмеченных с днём не
 * осталось или карточка сделана - срок карточки или последний день подзадач, что позже: иначе
 * карточка, у которой работа была в среду, прыгнула бы назад на понедельник. Без подзадач - её срок.
 */
export const cardDay = ({ done, due, subtasks }: Timed): TrackerDue | null => {
  const next = done
    ? null
    : pick(
        openSubtasks(subtasks).map((one) => one.due ?? due),
        (one, best) => one < best,
      )

  return next ?? pick([due, ...subtasks.map((one) => one.due)], (one, best) => one > best)
}

/** Общий срок, который впереди дня карточки: его показывают отдельно; null - он и есть этот день. */
export const dueAhead = (card: Timed): TrackerDue | null => {
  const day = cardDay(card)

  return !card.done && card.due && day && card.due.date > day.date ? card.due : null
}

/**
 * Карточку перенесли на другой день (null - «без срока»): какими становятся её срок и дни подзадач.
 * Едет то, что стояло на прежнем дне, и всё неотмеченное, что раньше нового: иначе она осталась бы на
 * том, что ближе. Срок - по тому же правилу, даже когда у всех подзадач свои дни: карточка на завтра
 * со сроком «сегодня» спорит сама с собой (ADR 0299). Срок впереди нового дня остаётся.
 */
export const daysMovedTo = (
  card: Timed,
  date: string | null,
): { due: TrackerDue | null; subtasks: { id: string; due: TrackerDue | null }[] } => {
  const { due, subtasks } = card

  if (date === null)
    return {
      due: null,
      subtasks: subtasks.filter((one) => one.due).map(({ id }) => ({ id, due: null })),
    }

  const moved = (list: readonly TrackerSubtask[], goes: (day: TrackerDue) => boolean) =>
    list.flatMap(({ id, due: day }) => (day && goes(day) ? [{ id, due: { ...day, date } }] : []))
  const open = card.done ? [] : openSubtasks(subtasks)

  // Работы не осталось: место держат срок и последний день подзадач - позже нового им не стоять.
  if (open.length === 0)
    return {
      due: { date, time: due?.time ?? null },
      subtasks: moved(subtasks, (day) => day.date > date),
    }

  const place = cardDay(card)?.date
  const goes = (day: TrackerDue) => day.date === place || day.date < date

  // Ни у одной неотмеченной дня нет - день карточке даёт срок.
  if (!due && open.every((one) => !one.due)) return { due: { date, time: null }, subtasks: [] }

  return {
    due: due && goes(due) ? { ...due, date } : due,
    subtasks: moved(open, goes),
  }
}

/**
 * Что в карточке дальше - подзадача для плитки. В дне недели (day) - та, ради которой карточка в нём
 * стоит; на канбане (day null) - ждущая, чей день пришёл, иначе первая, которую можно делать; все
 * ждут - ближайшая по дню. null - всё отмечено или подзадач нет.
 */
export const nextSubtask = (
  { due, subtasks }: Pick<Timed, 'due' | 'subtasks'>,
  day: string | null,
  today: string,
): TrackerSubtask | null => {
  const open = openSubtasks(subtasks)
  const here = day === null ? [] : open.filter((one) => (one.due ?? due)?.date === day)
  const ripe = open.find((one) => one.waits && one.due && one.due.date <= today)
  const byDay = pick(
    open.map((one) => one.due),
    (one, best) => one < best,
  )

  return (
    here.find((one) => !one.waits) ??
    here[0] ??
    ripe ??
    open.find((one) => !one.waits) ??
    open.find((one) => one.due === byDay) ??
    null
  )
}
