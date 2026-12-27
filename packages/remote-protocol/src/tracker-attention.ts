import type { TrackerDueWire, TrackerCardSummaryWire } from './planning-wire-types'

/**
 * Когда задача трекера ждёт человека (ADR 0237) - одно правило для IDE и телефона: IDE по нему
 * ставит задачи по порядку и решает, что отпадает, когда список не влез в кадр, телефон - кладёт
 * их в корзины «просрочено», «сегодня»… и считает метку на вкладке Tasks. Разойдись они - телефон
 * показал бы «сегодня» задачу, которую IDE отрезала как позднюю.
 */

type AttentionFields = Pick<TrackerCardSummaryWire, 'due' | 'day' | 'done' | 'checks'>

/**
 * Сравнение сроков: без срока - после любого, день без времени - раньше того же дня со временем.
 * Строки «YYYY-MM-DD HH:MM» сравниваются кодами, а не по языку: так они идут по времени.
 */
export const compareDue = (a: TrackerDueWire | null, b: TrackerDueWire | null): number => {
  if (!a || !b) return Number(!a) - Number(!b)

  const one = `${a.date} ${a.time ?? ''}`
  const two = `${b.date} ${b.time ?? ''}`

  return one < two ? -1 : one > two ? 1 : 0
}

/**
 * День задачи: срок или ближайшая неотмеченная подзадача (ADR 0296); IDE старше подзадач - срок.
 */
export const taskDay = (task: Pick<AttentionFields, 'due' | 'day'>): TrackerDueWire | null =>
  task.day === undefined ? task.due : task.day

/**
 * Срок внимания задачи: ближайший из её собственного дня, пока она не сделана, и срока
 * ближайшего открытого пункта лога. Пункт на сегодня поднимает в «сегодня» и карточку со сроком
 * позже или без срока, и уже сделанную: проверка - тоже работа. null - по дате ждать нечего. IDE
 * старше пунктов (поля checks нет) - собственный срок.
 */
export const attentionDue = (task: AttentionFields): TrackerDueWire | null => {
  const own = task.done ? null : taskDay(task)
  const check = task.checks?.next ?? null

  return compareDue(own, check) <= 0 ? own : check
}

/** Есть ли у задачи открытая работа: она не сделана или у неё есть открытые пункты лога. */
export const hasOpenWork = (task: AttentionFields): boolean =>
  !task.done || (task.checks?.open ?? 0) > 0
