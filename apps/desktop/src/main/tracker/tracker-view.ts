import { isRecord } from '@shared/records'
import type {
  TrackerDue,
  TrackerCard,
  TrackerList,
  TrackerLock,
  TrackerBoard,
  TrackerGroup,
  TrackerRepeat,
  TrackerBlocker,
  TrackerCardRef,
  TrackerCardRun,
  TrackerPriority,
  TrackerRunState,
  TrackerScenario,
} from '@shared/tracker'
import { isInQueue, TRACKER_PRIORITIES, TRACKER_ARCHIVE_DAYS } from '@shared/tracker'
import { dayTitle, dayGroupId } from '@shared/tracker-days'
import { dueKey } from '@shared/tracker-repeat'
import { cardDay, canRunClose } from '@shared/tracker-subtasks'
import { isHeld } from '@shared/tracker-waits'

import type { RunLink, AutoRunLink } from './tracker-book'
import { checksOf } from './tracker-comments-view'
import { dueOf, repeatOf, scenarioOf } from './tracker-fields'
import { templateOf } from './tracker-groups'
import { cardNumberOf } from './tracker-numbers'
import { obstaclesOf } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, valueOf, numberOf } from './tracker-records'
import { subtasksOf } from './tracker-subtasks'
import type { Ranked, TrackerTree } from './tracker-tree'
import { doneLast, blockerIdsOf } from './tracker-tree'

/** Состояние элемента очереди по связи карточки; gone - элемента больше нет. */
export type RunStateOf = (link: RunLink) => TrackerRunState

/** Что о карточках знает только этот компьютер: прогоны, их состояние и запуск в срок. */
export type CardLocal = {
  runs: Record<string, RunLink>
  autoRuns: Record<string, AutoRunLink>
  runState: RunStateOf
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Значение из записи, которое не прошло бы проверку правки, читается как пустое. */
const safely = <T>(read: () => T, fallback: T): T => {
  try {
    return read()
  } catch {
    return fallback
  }
}

export const dueValue = (record: TrackerRecord): TrackerDue | null =>
  safely(() => dueOf(valueOf(record, 'due') ?? null), null)

/** Повтор без срока не повторяет ничего - читается как пустой. */
export const repeatValue = (record: TrackerRecord): TrackerRepeat | null =>
  dueValue(record) ? safely(() => repeatOf(valueOf(record, 'repeat') ?? null), null) : null

export const scenarioValue = (record: TrackerRecord): TrackerScenario | null =>
  safely(() => scenarioOf(valueOf(record, 'scenario') ?? null), null)

const priorityValue = (record: TrackerRecord): TrackerPriority => {
  const value = valueOf(record, 'priority')

  return TRACKER_PRIORITIES.find((priority) => priority === value) ?? 4
}

/**
 * Прогон закрывает тот круг, на который карточку отправили: повторяющуюся, которую за время
 * прогона отметили руками (срок уже другой), второй раз не сдвигает. Связь без срока - из
 * прежней версии или карточка без срока.
 */
export const isSameRound = (card: TrackerRecord, link: RunLink): boolean => {
  const due = dueValue(card)

  return link.due === null || !repeatValue(card) || (due !== null && dueKey(due) === link.due)
}

/**
 * Почему карточка закрыта на правку (ADR 0110). Сценарий в очереди держит только свой круг:
 * повторяющаяся, отмеченная руками, уже в следующем, и «Undo» вернёт ей срок. Выполненная
 * сценарием - отметка записи, а не связь с очередью: связь живёт на одном компьютере и
 * пропадает с закрытой очередью.
 */
const lockOf = (
  record: TrackerRecord,
  link: RunLink | undefined,
  run: TrackerCardRun | null,
): TrackerLock | null => {
  if (link && !link.placeholder && isInQueue(run) && isSameRound(record, link)) return 'run'
  if (flagOf(record, 'done') && flagOf(record, 'doneByRun')) return 'done'

  return null
}

/** Прогон карточки на этом компьютере; null - не отправлялась или давно. */
const runOf = (record: TrackerRecord, local: CardLocal): TrackerCardRun | null => {
  const link = local.runs[record.id]

  return link
    ? {
        queueId: link.queueId,
        itemId: link.itemId,
        sentAt: link.sentAt,
        state: local.runState(link),
      }
    : null
}

/** Почему карточка закрыта на правку (ADR 0110); null - открыта. Без дерева: только отметки. */
export const cardLock = (record: TrackerRecord, local: CardLocal): TrackerLock | null =>
  lockOf(record, local.runs[record.id], runOf(record, local))

/**
 * Круги повторяющихся карточек, которые отпустили эту (ADR 0230): поле released, id повторяющейся
 * → срок сделанного круга (dueKey). Сделанный круг не делает повторяющуюся сделанной - она уезжает
 * на следующий срок, - поэтому ждущих её отпускает отметка у них самих.
 */
export const releasedOf = (record: TrackerRecord): Record<string, string> => {
  const value = valueOf(record, 'released')

  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string',
        ),
      )
    : {}
}

/**
 * Ждать ли карточку blocker уже не надо: она сделана, или это повторяющаяся, чей круг отпустил
 * ждущую и с тех пор не вернулся назад (её срок позже сделанного круга; «Undo» круга вернёт срок,
 * и ждущая снова ждёт).
 */
const isMet = (blocker: TrackerRecord, released: Record<string, string>): boolean => {
  const round = released[blocker.id]
  const due = dueValue(blocker)

  return flagOf(blocker, 'done') || (round !== undefined && due !== null && dueKey(due) > round)
}

export const cardRef = (record: TrackerRecord, done: boolean): TrackerCardRef => ({
  id: record.id,
  number: cardNumberOf(record),
  title: textOf(record, 'title'),
  done,
})

/**
 * Очередь, где стоит сценарий карточки на нынешний круг; null - не стоит. Пометка, прогон прошлого
 * круга повторяющейся и карточка, чья подзадача кого-то ждёт (ADR 0296), не в счёт: сделанной она не
 * станет.
 */
const queueOf = (tree: TrackerTree, record: TrackerRecord, local: CardLocal): string | null =>
  cardLock(record, local) === 'run' && canRunClose(subtasksOf(tree, record.id))
    ? (local.runs[record.id]?.queueId ?? null)
    : null

/**
 * Кого ждёт карточка: живые из её blockedBy. done - ждать её уже не надо: сделана или её круг
 * отпустил эту карточку; queueId - очередь, которая её сделает.
 */
export const blockersOf = (
  tree: TrackerTree,
  record: TrackerRecord,
  local: CardLocal,
  ids: readonly string[] = blockerIdsOf(record),
): TrackerBlocker[] => {
  const released = releasedOf(record)

  return ids.flatMap((id) => {
    const one = tree.alive(id, 'card')

    return one
      ? [{ ...cardRef(one, isMet(one, released)), queueId: queueOf(tree, one, local) }]
      : []
  })
}

/** Карточка для окна и модели из записи. */
export const cardOf = (record: TrackerRecord, local: CardLocal, tree: TrackerTree): TrackerCard => {
  const link = local.runs[record.id]
  const autoRun = local.autoRuns[record.id]
  const due = dueValue(record)
  const run = runOf(record, local)
  const blockers = blockersOf(tree, record, local)
  const obstacles = obstaclesOf(record)
  const subtasks = subtasksOf(tree, record.id)
  const done = flagOf(record, 'done')

  return {
    id: record.id,
    number: cardNumberOf(record),
    title: textOf(record, 'title'),
    subtitle: textOf(record, 'subtitle'),
    description: textOf(record, 'description'),
    due,
    repeat: repeatValue(record),
    priority: priorityValue(record),
    // Встречные правки двух машин могут оставить обе отметки: сделанная - не в работе.
    doing: flagOf(record, 'doing') && !done,
    done,
    doneAt: numberOf(record, 'doneAt'),
    subtasks,
    day: cardDay({ done, due, subtasks }),
    scenario: scenarioValue(record),
    blockedBy: blockers.map((one) => one.id),
    obstacles,
    autoRun: autoRun !== undefined,
    autoRunFailure: autoRun?.failure ?? null,
    autoRunSent: autoRun !== undefined && due !== null && autoRun.firedFor === dueKey(due),
    run,
    lock: lockOf(record, link, run),
    blockers,
    blocked: !done && isHeld({ blockers, obstacles, subtasks }),
    unblocks: tree.waitingFor(record.id).map((one) => cardRef(one, flagOf(one, 'done'))),
    comments: tree.children(record.id, 'comment').length,
    checks: checksOf(tree, record.id),
  }
}

/** Колонки канбана слева направо. */
const columnsOf = (
  tree: TrackerTree,
  listId: string,
  card: (record: TrackerRecord) => TrackerCard,
): TrackerGroup[] =>
  tree.children(listId, 'group').map(({ id, record }) => ({
    id,
    title: textOf(record, 'title'),
    subtitle: textOf(record, 'subtitle'),
    isDay: false,
    day: null,
    done: flagOf(record, 'done'),
    tasks: tree.tasks(id).map((one) => card(one.record)),
  }))

/** Дни недельного листа, где что-то есть, по порядку; карточки без срока - последними. */
const daysOf = (
  tree: TrackerTree,
  listId: string,
  card: (record: TrackerRecord) => TrackerCard,
): TrackerGroup[] => {
  const days = new Map<string | null, Ranked[]>()

  for (const one of tree.children(listId, 'card')) {
    const date = tree.dateOf(one.record)

    days.set(date, [...(days.get(date) ?? []), one])
  }

  return [...days]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a < b ? -1 : 1))
    .map(([date, tasks]) => ({
      id: dayGroupId(listId, date),
      title: dayTitle(date),
      subtitle: '',
      isDay: true,
      day: date,
      done: false,
      tasks: doneLast(tasks).map(({ record }) => card(record)),
    }))
}

/** Доска проекта IDE: листы по месту, архив - по времени ухода, новые сверху. */
export const boardOf = (
  tree: TrackerTree,
  spaceId: string,
  projectPath: string,
  local: CardLocal,
): TrackerBoard => {
  const card = (record: TrackerRecord) => cardOf(record, local, tree)
  const lists = tree.children(spaceId, 'project')

  return {
    projectPath,
    lists: lists
      .filter((one) => numberOf(one.record, 'archivedAt') === null)
      .map(({ id, record }): TrackerList => {
        const template = templateOf(record)

        return {
          id,
          title: textOf(record, 'title'),
          description: textOf(record, 'description'),
          template,
          groups: (template === 'week' ? daysOf : columnsOf)(tree, id, card),
        }
      }),
    archived: lists
      .flatMap(({ id, record }) => {
        const archivedAt = numberOf(record, 'archivedAt')

        return archivedAt === null
          ? []
          : [
              {
                id,
                title: textOf(record, 'title'),
                description: textOf(record, 'description'),
                template: templateOf(record),
                archivedAt,
                purgeAt: archivedAt + TRACKER_ARCHIVE_DAYS * DAY_MS,
              },
            ]
      })
      .sort((a, b) => b.archivedAt - a.archivedAt),
  }
}

/** Листы в архиве, срок которых вышел: их удаляет сам трекер. */
export const expiredArchives = (tree: TrackerTree, now: number): string[] =>
  tree
    .all('project')
    .filter((record) => {
      const archivedAt = numberOf(record, 'archivedAt')

      return (
        !flagOf(record, 'deleted') &&
        archivedAt !== null &&
        now - archivedAt >= TRACKER_ARCHIVE_DAYS * DAY_MS
      )
    })
    .map((record) => record.id)
