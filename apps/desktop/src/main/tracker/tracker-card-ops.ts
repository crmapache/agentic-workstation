import type { TrackerOp, TrackerRepeated, TrackerCardFields } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'
import type { TrackerSubtaskFields } from '@shared/tracker-subtasks'
import { cardDay, openSubtasks, subtasksHold } from '@shared/tracker-subtasks'
import { isHeldOutside } from '@shared/tracker-waits'

import { rankBetween } from '../cloud/sync-rank'
import { timingOf, openAgain, completeCard } from './tracker-complete'
import { dayMoveOf, followDay, dueInPlace } from './tracker-day'
import { dueValue, cardFieldsOf, TrackerError } from './tracker-fields'
import { followDone } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import { cardSlot, openGroup, openBranch, assertBlockers, assertOpenFields } from './tracker-guards'
import { nextCardNumber } from './tracker-numbers'
import { obstaclesOf, obstacleFields, withObstacleIds } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, valueOf } from './tracker-records'
import { subtasksOf, tickFields, hasOpenSubtasks, subtaskDraftsOf } from './tracker-subtasks'
import { blockerIdsOf } from './tracker-tiers'
import type { TrackerTree } from './tracker-tree'
import { blockersOf, repeatValue } from './tracker-view'

type CardCreate = Extract<TrackerOp, { kind: 'card.create' }>
type CardMove = Extract<TrackerOp, { kind: 'card.move' }>

/**
 * Поля записи карточки: запуск в срок - не поле, он живёт только в книге этого компьютера, а
 * обстоятельства - каждое своим полем (tracker-obstacles.ts).
 */
type CardRecordFields = Omit<TrackerCardFields, 'autoRun' | 'obstacles'>

const EMPTY_CARD: Omit<CardRecordFields, 'title'> = {
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  scenario: null,
  blockedBy: [],
}

/**
 * Потолок карточки в байтах: запись уходит в облако одним шифром (потолок шифра - 96 КиБ base64,
 * около 72 КиБ текста). Лимиты полей считаются в знаках, а кириллица - два байта на знак: без этой
 * проверки карточка у предела полей молча осталась бы неотправленной.
 */
const MAX_CARD_BYTES = 60_000

const checkSize = (fields: Record<string, unknown>) => {
  if (Buffer.byteLength(JSON.stringify(fields)) > MAX_CARD_BYTES) throw new TrackerError('tooLong')
}

/** Запуск в срок на этом компьютере: включённый помнит папку проекта, откуда его включили. */
const setAutoRun = (ctx: OpContext, cardId: string, on: boolean | undefined) => {
  if (on === undefined) return

  const current = ctx.book.autoRuns()[cardId]

  ctx.book.setAutoRun(
    cardId,
    on
      ? { projectPath: ctx.projectPath, firedFor: current?.firedFor ?? null, failure: null }
      : null,
  )
}

/**
 * Отметки «сделано» и «в работе» - только у карточки, которой ничего не надо ждать (ADR 0230, 0274):
 * ждущая недоступна, пока не сделано и не случилось то, чего она ждёт. Чего она ждёт, - уже с этой
 * правкой. «В работе» держат и её подзадачи, когда ждут все оставшиеся (ADR 0296); «сделано» - любая
 * неотмеченная, если человек не ответил, что закрывает и их (finish). Снять отметку можно всегда.
 */
const assertFree = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  fields: Partial<TrackerCardFields>,
  finish = false,
) => {
  const closes = fields.done === true && !flagOf(card, 'done')
  const starts = fields.doing === true && !flagOf(card, 'doing')

  if (!closes && !starts) return

  const waits = {
    blockers: blockersOf(tree, card, ctx.local, fields.blockedBy ?? blockerIdsOf(card)),
    obstacles: fields.obstacles ?? obstaclesOf(card),
  }

  if (isHeldOutside(waits)) throw new TrackerError('blocked')
  if (closes && !finish && hasOpenSubtasks(tree, card.id)) throw new TrackerError('openSubtasks')
  if (!closes && subtasksHold(subtasksOf(tree, card.id))) throw new TrackerError('blocked')
}

/** Подзадачи записями под карточкой, по порядку: с места first, раньше места before (null - в конец). */
export const addSubtasks = (
  ctx: OpContext,
  cardId: string,
  items: readonly TrackerSubtaskFields[],
  first: string = rankBetween(null, null),
  before: string | null = null,
): string[] => {
  const card = ctx.book.get(cardId)
  let rank = first

  return items.map((fields, index) => {
    if (index > 0) rank = rankBetween(rank, before)

    return ctx.book.create('subtask', {
      card: cardId,
      ...fields,
      ...tickFields(null, card, fields.done),
      rank,
    })
  })
}

/**
 * Новая карточка - задача группы (без beforeId - в конец). На недельном листе её день - срок: свой,
 * а без него - день, в который её кладут (ADR 0289). В колонке сделанного она рождается сделанной,
 * а сделанная - в ней. Номер - следующий по всему аккаунту (ADR 0229) и сразу, без связи с облаком
 * тоже: совпадение с номером другой машины сведёт healNumbers. Ждать может задачи, которые уже есть
 * на доске, и обстоятельства словами (ADR 0274); ждущая не рождается сделанной, и с неотмеченными
 * подзадачами (ADR 0296) - тоже.
 */
export const createCard = (ctx: OpContext, tree: TrackerTree, op: CardCreate): string => {
  const place = openGroup(ctx, tree, op.groupId)
  const { autoRun, obstacles = [], ...given } = cardFieldsOf(op.fields)
  const subtasks = subtaskDraftsOf(op.subtasks ?? [])
  const due = dueInPlace(place, given.due)
  const parsed = { ...given, ...(due !== undefined && { due }) }
  const fields: Omit<CardRecordFields, 'title'> & Partial<CardRecordFields> = {
    ...EMPTY_CARD,
    ...parsed,
    ...timingOf({ due: null, repeat: null }, parsed, ctx.now),
  }

  if (place.kind === 'column' && flagOf(place.holder, 'done')) fields.done = true
  // Повторяющаяся карточка сделанной не рождается: «сделано» у неё - сдвиг срока.
  if (fields.repeat) fields.done = false
  // Сделанная - уже не в работе (ADR 0158).
  if (fields.done) fields.doing = false

  const waiting = obstacleFields(null, withObstacleIds(null, obstacles), ctx.now)

  checkSize({ ...fields, ...waiting })
  assertBlockers(ctx, tree, null, fields.blockedBy)

  const waits =
    obstacles.some((one) => !one.done) ||
    fields.blockedBy.some((id) => {
      const one = tree.alive(id, 'card')

      return one !== undefined && !flagOf(one, 'done')
    })

  if ((fields.done || fields.doing) && waits) throw new TrackerError('blocked')
  if (fields.done && openSubtasks(subtasks).length > 0) throw new TrackerError('openSubtasks')

  // Соседи - карточки того же дня: его решают срок и подзадачи, а не присланная группа.
  const steps = subtasks.map((one) => ({ id: '', ...one }))
  const day = cardDay({ ...fields, subtasks: steps })
  const groupId = place.kind === 'day' ? dayGroupId(place.holder.id, day?.date ?? null) : place.id
  const id = ctx.book.create('card', {
    ...fields,
    ...waiting,
    group: place.holder.id,
    rank: cardSlot(ctx, tree, groupId, op.beforeId ?? null, null, waits || subtasksHold(steps)),
    number: nextCardNumber(ctx.book.records()),
    doneAt: fields.done ? ctx.now : null,
  })
  const card = ctx.book.get(id)

  addSubtasks(ctx, id, subtasks)
  if (card && fields.done) followDone(ctx.book, tree, card)
  setAutoRun(ctx, id, autoRun)

  return id
}

/**
 * Правка полей карточки. Отметка «сделано» ставит время выполнения, а у повторяющейся - сдвигает
 * срок (completeCard); снятая отметка время и отметку прогона снимает. Карточка со сценарием в
 * работе принимает только текст, «в работе» и «сделано» (ADR 0110, 0158, 0215). finish - вместе с
 * «сделано» отметить оставшиеся подзадачи. Ответ - сдвиг повторяющейся для «Undo».
 */
export const updateCard = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  raw: Partial<TrackerCardFields>,
  finish = false,
): TrackerRepeated | null => {
  const incoming = cardFieldsOf(raw)

  if (incoming.obstacles) incoming.obstacles = withObstacleIds(card, incoming.obstacles)

  // «В работе» и «сделано» друг друга исключают (ADR 0158): отметка «в работе» у сделанной
  // открывает её, как снятая галочка (и выполненную сценарием, ADR 0110), а «сделано» снимает
  // «в работе». Прислали обе - решает «сделано»: это конец работы. У ещё не сделанной «в работе»
  // снимает completeCard - он и помнит её для «Undo» повторяющейся.
  if (incoming.doing === true && incoming.done === undefined && flagOf(card, 'done'))
    incoming.done = false
  if (incoming.done === true) {
    if (flagOf(card, 'done')) incoming.doing = false
    else delete incoming.doing
  }

  assertOpenFields(ctx, tree, card, incoming)
  if (incoming.blockedBy) assertBlockers(ctx, tree, card.id, incoming.blockedBy)
  assertFree(ctx, tree, card, incoming, finish)

  const { autoRun, obstacles, ...parsed } = incoming
  const { done: sent, ...fields } = {
    ...parsed,
    ...(obstacles && obstacleFields(card, obstacles, ctx.now)),
    ...timingOf({ due: dueValue(card), repeat: repeatValue(card) }, parsed, ctx.now),
  }

  // Правило, скрытое без срока (встречные правки: здесь сняли срок, там поправили правило), не
  // оживает, когда карточке снова ставят срок: человек видел «Does not repeat».
  if (fields.due && fields.repeat === undefined && !repeatValue(card) && valueOf(card, 'repeat'))
    fields.repeat = null

  // Сделанная карточка, получившая повтор, снова открыта: дальше её круг, а не погашенная навсегда.
  const done = sent ?? (fields.repeat && flagOf(card, 'done') ? false : undefined)

  checkSize({
    ...Object.fromEntries(Object.entries(card.fields).map(([name, field]) => [name, field[0]])),
    ...fields,
  })

  const wasOn = tree.dateOf(card)

  ctx.book.write(card.id, fields, true)
  followDay(ctx, tree, card, wasOn)
  // Без сценария запускать в срок нечего: отвязка выключает и запуск, если его не прислали.
  setAutoRun(ctx, card.id, autoRun ?? (fields.scenario === null ? false : undefined))

  if (done === undefined || done === flagOf(card, 'done')) return null
  if (done) return completeCard(ctx.book, tree, card, ctx.now)

  openAgain(ctx.book, tree, card)

  return null
}

/**
 * Перенос карточки в группу (в ту же - смена порядка). Задачи, которые её ждут, остаются на своих
 * местах: они держатся за неё ожиданием, а не местом (ADR 0230). День недельного листа - со сроком и
 * подзадачами на него (dayMoveOf), колонка сделанного - с отметкой «сделано», а из неё - со снятой (ADR 0289).
 * Повторяющаяся в колонке сделанного не остаётся: сделан её круг, и она стоит, где стояла, со
 * следующим сроком. Ответ - сдвиг повторяющейся для «Undo».
 */
export const moveCard = (
  ctx: OpContext,
  tree: TrackerTree,
  op: CardMove,
): TrackerRepeated | null => {
  const card = openBranch(ctx, tree, op.id, 'card')
  const place = openGroup(ctx, tree, op.groupId)
  const from = refOf(card, 'group') ?? ''
  const column = tree.alive(from, 'group')
  const closes = place.kind === 'column' && flagOf(place.holder, 'done') && !flagOf(card, 'done')
  const opens =
    column !== undefined &&
    column.id !== place.holder.id &&
    flagOf(column, 'done') &&
    flagOf(card, 'done') &&
    !flagOf(place.holder, 'done')

  if (closes) assertFree(ctx, tree, card, { done: true }, op.finish)
  if (closes && repeatValue(card)) return completeCard(ctx.book, tree, card, ctx.now)

  const moved = dayMoveOf(ctx, tree, card, place)
  // Недельный лист без дня: карточка встаёт в день своего срока.
  const groupId =
    place.kind === 'day' && place.date === undefined
      ? dayGroupId(place.holder.id, tree.dateOf(card))
      : place.id

  ctx.book.write(
    card.id,
    {
      group: place.holder.id,
      rank: cardSlot(ctx, tree, groupId, op.beforeId, card),
      ...moved.fields,
      ...(closes && column && { cameFrom: column.id }),
    },
    true,
  )

  for (const { id, due } of moved.subtasks) ctx.book.write(id, { due }, true)
  if (closes) completeCard(ctx.book, tree, card, ctx.now)
  if (opens) ctx.book.write(card.id, { done: false, doneAt: null, doneByRun: false }, true)

  return null
}
