import type { TrackerOp, TrackerRepeated, TrackerCardFields } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'
import { isHeld } from '@shared/tracker-waits'

import { timingOf, completeCard } from './tracker-complete'
import { dueInPlace, dueFieldsFor } from './tracker-day'
import { cardFieldsOf, TrackerError } from './tracker-fields'
import { groupOn, groupIdOf, followDone } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import {
  openGroup,
  openBranch,
  slotBefore,
  assertBlockers,
  assertOpenFields,
} from './tracker-guards'
import { nextCardNumber } from './tracker-numbers'
import { obstaclesOf, obstacleFields, withObstacleIds } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, valueOf, dueDateOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'
import { blockerIdsOf } from './tracker-tree'
import { dueValue, blockersOf, repeatValue } from './tracker-view'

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
 * правкой. Снять отметку можно всегда.
 */
const assertFree = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  fields: Partial<TrackerCardFields>,
) => {
  const marks =
    (fields.done === true && !flagOf(card, 'done')) ||
    (fields.doing === true && !flagOf(card, 'doing'))

  const waits = {
    blockers: blockersOf(tree, card, ctx.local, fields.blockedBy ?? blockerIdsOf(card)),
    obstacles: fields.obstacles ?? obstaclesOf(card),
  }

  if (marks && isHeld(waits)) throw new TrackerError('blocked')
}

/**
 * Новая карточка - задача группы (без beforeId - в конец). На недельном листе её день - срок: свой,
 * а без него - день, в который её кладут (ADR 0289). В колонке сделанного она рождается сделанной,
 * а сделанная - в ней. Номер - следующий по всему аккаунту (ADR 0229) и сразу, без связи с облаком
 * тоже: совпадение с номером другой машины сведёт healNumbers. Ждать может задачи, которые уже есть
 * на доске, и обстоятельства словами (ADR 0274); ждущая не рождается сделанной.
 */
export const createCard = (ctx: OpContext, tree: TrackerTree, op: CardCreate): string => {
  const place = openGroup(ctx, tree, op.groupId)
  const { autoRun, obstacles = [], ...given } = cardFieldsOf(op.fields)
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

  // Соседи - карточки того же дня: день недельного листа решает срок, а не присланная группа.
  const groupId =
    place.kind === 'day' ? dayGroupId(place.holder.id, fields.due?.date ?? null) : place.id
  const id = ctx.book.create('card', {
    ...fields,
    ...waiting,
    group: place.holder.id,
    rank: slotBefore(ctx, tree.tasks(groupId), op.beforeId ?? null),
    number: nextCardNumber(ctx.book.records()),
    doneAt: fields.done ? ctx.now : null,
  })
  const card = ctx.book.get(id)

  if (card && fields.done) followDone(ctx.book, tree, card)
  setAutoRun(ctx, id, autoRun)

  return id
}

/**
 * Правка полей карточки. Отметка «сделано» ставит время выполнения, а у повторяющейся - сдвигает
 * срок (completeCard); снятая отметка время и отметку прогона снимает. Карточка со сценарием в
 * работе принимает только текст, «в работе» и «сделано» (ADR 0110, 0158, 0215). Ответ - сдвиг
 * повторяющейся для «Undo».
 */
export const updateCard = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  raw: Partial<TrackerCardFields>,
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
  assertFree(ctx, tree, card, incoming)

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

  const wasOn = dueDateOf(card)

  ctx.book.write(card.id, fields, true)
  if (dueDateOf(card) !== wasOn) putLast(ctx, tree, card)
  // Без сценария запускать в срок нечего: отвязка выключает и запуск, если его не прислали.
  setAutoRun(ctx, card.id, autoRun ?? (fields.scenario === null ? false : undefined))

  if (done === undefined || done === flagOf(card, 'done')) return null
  if (done) return completeCard(ctx.book, tree, card, ctx.now)

  openAgain(ctx, tree, card)

  return null
}

/** Снятая галочка: карточка снова открыта и уходит из колонки сделанного. */
const openAgain = (ctx: OpContext, tree: TrackerTree, card: TrackerRecord) => {
  ctx.book.write(card.id, { done: false, doneAt: null, doneByRun: false }, true)
  followDone(ctx.book, tree, card)
}

/** Срок сменили - на недельном листе карточка встала в другой день, последней в нём. */
const putLast = (ctx: OpContext, tree: TrackerTree, card: TrackerRecord) => {
  const place = groupOn(tree, refOf(card, 'group') ?? '')

  if (place?.kind !== 'day') return

  const tasks = tree.tasks(groupIdOf(tree, card)).filter((one) => one.id !== card.id)

  ctx.book.write(card.id, { rank: slotBefore(ctx, tasks, null) }, true)
}

/**
 * Перенос карточки в группу (в ту же - смена порядка). Задачи, которые её ждут, остаются на своих
 * местах: они держатся за неё ожиданием, а не местом (ADR 0230). День недельного листа - со сроком
 * на него, колонка сделанного - с отметкой «сделано», а из неё - со снятой (ADR 0289).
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

  if (closes) assertFree(ctx, tree, card, { done: true })
  if (closes && repeatValue(card)) return completeCard(ctx.book, tree, card, ctx.now)

  const dueFields = dueFieldsFor(ctx, card, place)
  // Недельный лист без дня: карточка встаёт в день своего срока.
  const groupId =
    place.kind === 'day' && place.date === undefined
      ? dayGroupId(place.holder.id, dueDateOf(card))
      : place.id
  const list = tree.tasks(groupId).filter((one) => one.id !== card.id)

  ctx.book.write(
    card.id,
    {
      group: place.holder.id,
      rank: slotBefore(ctx, list, op.beforeId),
      ...dueFields,
      ...(closes && column && { cameFrom: column.id }),
    },
    true,
  )

  if (closes) completeCard(ctx.book, tree, card, ctx.now)
  if (opens) ctx.book.write(card.id, { done: false, doneAt: null, doneByRun: false }, true)

  return null
}
