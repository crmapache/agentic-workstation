import type { AiWriting } from './ai-writing'
import type { TrackerOp } from './tracker'

/**
 * Сортировка задач группы ИИ (ADR 0275): что делать первым - выше. Идёт в фоне у главного процесса,
 * как задание и сценарий от ИИ (ADR 0213): в колонке стоит плашка с отменой, порядок встаёт сам.
 */

/** Какую группу сортировать и на чьей доске: проект IDE путём, именем и отметкой дома. */
export type TrackerSortAsk = {
  groupId: string
  projectPath: string
  projectName: string
  home: boolean
}

/**
 * Почему не отсортировано: никто из цепочки не ответил (detail - слова каждого), группы больше нет
 * или она в архиве, сбой самой IDE.
 */
export type TrackerSortFailure = { error: 'noAnswer' | 'gone' | 'failed'; detail: string }

export type TrackerSorting = AiWriting<TrackerSortAsk, TrackerSortFailure>

/**
 * Группа отсортирована: её название, почему порядок такой - словами ИИ, и правка, которая вернёт
 * прежний порядок; undo null - порядок уже был верным, ничего не сдвинулось.
 */
export type TrackerSorted = {
  projectPath: string
  title: string
  why: string
  undo: Extract<TrackerOp, { kind: 'group.sort' }> | null
}

/** Сортировать нечего, пока открытых задач меньше двух. */
export const canSort = (group: { tasks: readonly { done: boolean }[] }): boolean =>
  group.tasks.filter((card) => !card.done).length > 1
