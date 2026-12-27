import { COMMENT_LIMITS } from '@shared/tracker-comments'
import type { TrackerSubtaskOp } from '@shared/tracker-subtasks'
import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'
import { numberedTitle } from '@shared/tracker-text'
import { TIER } from '@shared/tracker-waits'

import { rankBetween } from '../cloud/sync-rank'
import { createCard, addSubtasks } from './tracker-card-ops'
import { writeLog } from './tracker-comment-ops'
import { dueValue, TrackerError } from './tracker-fields'
import { groupOn, groupIdOf, workColumn } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import { openBranch } from './tracker-guards'
import { moveInside } from './tracker-heirs'
import { obstaclesOf } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, textOf } from './tracker-records'
import { subtaskOf, subtaskFieldsOf } from './tracker-subtasks'
import { tierIn, blockerIdsOf } from './tracker-tiers'
import type { TrackerTree } from './tracker-tree'
import { cardRef, cardLock, blockersOf, repeatValue, scenarioValue } from './tracker-view'

/**
 * Подзадача ↔ карточка (ADR 0296): шаг, выросший в свою задачу, становится карточкой, а карточка,
 * которая была шагом чужой, - её подзадачей. Ничего написанного не теряется: описание и комментарии
 * уходят в лог, ожидание - в «ждём».
 */

/**
 * Подзадача становится карточкой сразу под своей: текст - заголовком, день - сроком, «ждём» -
 * обстоятельством (у отмеченной - случившимся). На недельном листе подзадача без своего дня стояла на
 * сроке карточки - там остаётся и новая. Неотмеченная из колонки сделанного уходит туда, где работают:
 * в ней карточка родилась бы закрытой. Саму подзадачу удаляет тот, кто зовёт. Ответ - id карточки.
 */
export const extractSubtask = (
  ctx: OpContext,
  tree: TrackerTree,
  record: TrackerRecord,
  card: TrackerRecord,
): string => {
  const { text, done, due, waits } = subtaskOf(record, card)
  const holder = refOf(card, 'group') ?? ''
  const place = groupOn(tree, holder)
  const leaves = !done && place?.kind === 'column' && flagOf(place.holder, 'done')
  const column = leaves ? workColumn(tree, refOf(place.holder, 'flow') ?? '', card) : null
  const tier = done ? TIER.done : waits ? TIER.held : TIER.free
  const slots = tree.slots(groupIdOf(tree, card))
  // Под своей, а если она в другом ярусе (ADR 0300) - на то же место среди карточек своего.
  const next = column
    ? undefined
    : slots
        .slice(slots.findIndex((one) => one.id === card.id) + 1)
        .find((one) => tierIn(tree, one.record) === tier)

  return createCard(ctx, tree, {
    kind: 'card.create',
    groupId: column?.id ?? holder,
    beforeId: next?.id ?? null,
    fields: {
      title: text,
      done,
      due: due ?? (place?.kind === 'day' ? dueValue(card) : null),
      obstacles: waits ? [{ id: record.id, text: waits, done }] : [],
    },
  })
}

type Wait = { text: string; done: boolean }

/**
 * Чего карточка ждала, словами: карточки, которых ещё ждать, - номером с заголовком. Та, в которую она входит, не в счёт:
 * ждать саму себя подзадаче незачем.
 */
const waitsOf = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  intoId: string,
): Wait[] => [
  ...blockersOf(tree, card, ctx.local)
    .filter((one) => !one.done && one.id !== intoId)
    .map((one) => ({ text: numberedTitle(one), done: false })),
  ...obstaclesOf(card).map(({ text, done }) => ({ text, done })),
]

/** Подзадачу держит только то, что ещё не случилось; длинный список - началом, целиком он в логе. */
const waitsLine = (waits: readonly Wait[]): string => {
  const line = waits
    .filter((one) => !one.done)
    .map((one) => one.text)
    .join(', ')

  return line.length > SUBTASK_LIMITS.waits ? `${line.slice(0, SUBTASK_LIMITS.waits - 1)}…` : line
}

/**
 * Что из карточки не помещается в подзадачу - в лог той, куда она вошла: описание, заголовок, если
 * подзадаче дали другой текст, и ожидания, если какое-то случилось или не влезло. null - всё поместилось.
 */
const leftover = (
  card: TrackerRecord,
  fields: { text: string; waits: string },
  waits: readonly Wait[],
): string | null => {
  const isWhole = fields.waits === waits.map((one) => one.text).join(', ')
  const parts = [
    textOf(card, 'subtitle'),
    textOf(card, 'description'),
    isWhole
      ? ''
      : ['Waited for:', ...waits.map((one) => `- [${one.done ? 'x' : ' '}] ${one.text}`)].join(
          '\n',
        ),
  ].filter(Boolean)
  const from = `From ${numberedTitle(cardRef(card, false))}`

  if (parts.length > 0) return `${from}:\n\n${parts.join('\n\n')}`

  return fields.text === textOf(card, 'title').trim() ? null : from
}

/**
 * Кто ждал ушедшую карточку, ждёт теперь ту, куда она вошла: шаг сделают вместе с ней. Сделанную уже
 * никто не ждёт; ожидание, которое замкнулось бы в круг, снято.
 */
const repoint = (ctx: OpContext, tree: TrackerTree, card: TrackerRecord, intoId: string) => {
  for (const one of tree.waitingFor(card.id)) {
    const keeps = !flagOf(card, 'done') && one.id !== intoId && !tree.reaches(intoId, one.id)
    const ids = blockerIdsOf(one).flatMap((id) => (id !== card.id ? [id] : keeps ? [intoId] : []))

    ctx.book.write(one.id, { blockedBy: [...new Set(ids)] }, true)
  }
}

/**
 * Карточка становится подзадачей другой той же доски: заголовок (или text) - текстом, срок - днём,
 * свои подзадачи - следом за ней. Описание уходит комментарием, комментарии с файлами переезжают в
 * лог той же карточки. Карточка с повтором, с несделанным сценарием или в очереди подзадачей не
 * станет: у подзадачи ни того, ни другого нет, и они молча пропали бы.
 */
export const absorbCard = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerSubtaskOp, { kind: 'card.absorb' }>,
): { created: string | null; removed: string[] } => {
  const card = openBranch(ctx, tree, op.id, 'card')
  const into = openBranch(ctx, tree, op.intoId, 'card')
  const done = flagOf(card, 'done')

  if (card.id === into.id || repeatValue(card) || (scenarioValue(card) && !done))
    throw new TrackerError('notSubtask')
  if (cardLock(card, ctx.local) === 'run') throw new TrackerError('locked')

  const own = tree.children(card.id, 'subtask')
  const siblings = tree.children(into.id, 'subtask')

  if (siblings.length + own.length + 1 > SUBTASK_LIMITS.count) throw new TrackerError('badSubtask')

  const due = dueValue(card)
  const waits = waitsOf(ctx, tree, card, into.id)
  const fields = subtaskFieldsOf({
    text: op.text ?? textOf(card, 'title'),
    done,
    due,
    waits: done ? '' : waitsLine(waits),
  })
  const step = { text: fields.text ?? '', done, due, waits: fields.waits ?? '' }
  const log = leftover(card, step, waits)
  let rank = rankBetween(siblings.at(-1)?.rank ?? null, null)
  const [created = null] = addSubtasks(ctx, into.id, [step], rank)

  // Свои подзадачи - следом за ней.
  for (const { id } of own) {
    rank = rankBetween(rank, null)
    ctx.book.write(id, { rank }, true)
  }

  moveInside(ctx.book, tree, card, into)

  if (log) {
    // Описание само бывает длиной в потолок комментария: хвост - следующей записью, а не обрезан.
    for (let at = 0; at < log.length; at += COMMENT_LIMITS.text)
      writeLog(ctx, into.id, log.slice(at, at + COMMENT_LIMITS.text))
  }

  repoint(ctx, tree, card, into.id)
  // Всё своё карточка уже отдала - уходит одна она и помнит, чем стала: дописанное в неё на другом
  // компьютере найдёт дорогу (tracker-heirs.ts).
  ctx.book.write(card.id, { deleted: true, became: created }, true)

  return { created, removed: [card.id] }
}
