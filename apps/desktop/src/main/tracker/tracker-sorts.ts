import type { AiChoice } from '@shared/ide-prefs'
import { MINUTE_MS } from '@shared/time-units'
import type { TrackerCard, TrackerBoard } from '@shared/tracker'
import type {
  TrackerSorted,
  TrackerSortAsk,
  TrackerSorting,
  TrackerSortFailure,
} from '@shared/tracker-sort'
import { canSort } from '@shared/tracker-sort'

import { AiWritings } from '../agents/ai-writings'
import type { WritingResult } from '../agents/ai-writings'
import { askChain } from '../providers/ask-chain'
import type { AskProvider } from '../providers/ask-provider'
import type { TrackerService } from './tracker-service'
import { sortedIds } from './tracker-sort-order'
import type { SortPlace } from './tracker-sort-prompt'
import { sortPrompt, SORT_SCHEMA, sortAnswerOf } from './tracker-sort-prompt'
import type { TrackerPlace } from './tracker-spaces'

/**
 * Один провайдер думает не дольше. С запасом: шесть задач Opus с усилием xhigh разложил за 7 секунд,
 * но в группе бывает два десятка с описаниями и логом, а локальная модель думает минутами.
 */
const ASK_MS = 8 * MINUTE_MS

export type TrackerSortsHost = {
  tracker: Pick<TrackerService, 'board' | 'apply' | 'logOf'>
  ask: AskProvider
  /** Кто сортирует: Settings → Tracker, основной и запасные. */
  chain: () => readonly AiChoice[]
  /** Пустая своя папка вопроса: без хуков и правил чужого проекта. */
  cwd: string
  onChange: (sortings: TrackerSorting[]) => void
  onSorted: (sorted: TrackerSorted) => void
  now: () => number
}

const placeOf = (ask: TrackerSortAsk): TrackerPlace => ({
  rootPath: ask.projectPath,
  name: ask.projectName,
  home: ask.home,
})

/** Группа на открытой части доски; null - удалили или проект ушёл в архив. */
const groupOn = (board: TrackerBoard, groupId: string): SortPlace | null => {
  for (const project of board.projects) {
    for (const flow of project.flows) {
      const group = flow.groups.find((one) => one.id === groupId)

      if (group) return { project, flow, group }
    }
  }

  return null
}

const cardsById = (board: TrackerBoard): Map<string, TrackerCard> =>
  new Map(
    board.projects.flatMap((project) =>
      project.flows.flatMap((flow) =>
        flow.groups.flatMap((group) => group.tasks.map((card) => [card.id, card] as const)),
      ),
    ),
  )

const GONE: WritingResult<TrackerSortFailure> = { failure: { error: 'gone', detail: '' } }

/**
 * Сортировка задач группы ИИ (ADR 0275). Плашка с отменой и повтором - общая у работ ИИ в фоне
 * (AiWritings, ADR 0213); здесь - что значит «отсортировать»: вопрос цепочке провайдеров и одна
 * правка доски. Порядок ложится на доску, какая она к ответу: пока модель думала, задачу могли
 * добавить, сделать или перенести.
 */
export const trackerSorts = (host: TrackerSortsHost) => {
  const asked = new Map<string, AbortController>()

  const sort = async (
    ask: TrackerSortAsk,
    signal: AbortSignal,
    alive: () => boolean,
  ): Promise<WritingResult<TrackerSortFailure>> => {
    const place = placeOf(ask)
    const board = await host.tracker.board(place)
    const before = groupOn(board, ask.groupId)

    if (!before) return GONE
    // Пока отказ висел, задачи сделали: сортировать нечего, плашка просто уходит.
    if (!canSort(before.group)) return { done: true }

    const cards = cardsById(board)
    const answer = await askChain(host.ask, host.chain(), {
      prompt: sortPrompt(
        before,
        host.now(),
        (id) => cards.get(id),
        (id) => host.tracker.logOf(id),
      ),
      schema: SORT_SCHEMA,
      cwd: host.cwd,
      timeoutMs: ASK_MS,
      signal,
      read: (output) => sortAnswerOf(output, before.group.tasks),
      empty: 'the answer names no task of the group.',
    })

    if (!alive()) return { cancelled: true }
    if ('refusals' in answer)
      return { failure: { error: 'noAnswer', detail: answer.refusals.join('\n') } }

    const now = groupOn(await host.tracker.board(place), ask.groupId)

    if (!alive()) return { cancelled: true }
    if (!now) return GONE

    const previous = now.group.tasks.map((card) => card.id)
    const order = sortedIds(now.group.tasks, answer.value.order)
    const moved = order.join() !== previous.join()

    if (moved) {
      const outcome = await host.tracker.apply(place, {
        kind: 'group.sort',
        id: ask.groupId,
        order,
      })

      if (!outcome.ok) return GONE
    }

    host.onSorted({
      projectPath: ask.projectPath,
      title: now.group.title,
      why: answer.value.why,
      undo: moved ? { kind: 'group.sort', id: ask.groupId, order: previous } : null,
    })

    return { done: true }
  }

  const writings = new AiWritings<TrackerSortAsk, TrackerSortFailure>({
    write: async (id, ask, alive) => {
      const controller = new AbortController()

      asked.set(id, controller)

      try {
        return await sort(ask, controller.signal, alive)
      } finally {
        asked.delete(id)
      }
    },
    cancel: (id) => asked.get(id)?.abort(),
    crashed: { error: 'failed', detail: '' },
    onChange: host.onChange,
    now: host.now,
  })

  return {
    view: () => writings.view(),
    /** Одна сортировка на группу: идущую второе нажатие не повторяет, а отказ сменяет новая. */
    start: (place: TrackerPlace, groupId: string): TrackerSorting[] => {
      const current = writings.view().find((one) => one.groupId === groupId)

      if (current && !current.failure) return writings.view()
      if (current) writings.drop(current.id)

      return writings.start({
        groupId,
        projectPath: place.rootPath,
        projectName: place.name,
        home: place.home,
      })
    },
    retry: (id: string) => writings.retry(id),
    drop: (id: string) => writings.drop(id),
    stopAll: () => writings.stopAll(),
  }
}

export type TrackerSorts = ReturnType<typeof trackerSorts>
