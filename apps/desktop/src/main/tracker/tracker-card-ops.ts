import type { TrackerOp, TrackerRepeated, TrackerCardFields } from '@shared/tracker'
import { isHeld } from '@shared/tracker-waits'

import { timingOf, completeCard } from './tracker-complete'
import { dayFollower } from './tracker-day'
import { cardFieldsOf, TrackerError } from './tracker-fields'
import type { OpContext } from './tracker-guards'
import { openBranch, slotBefore, assertBlockers, assertOpenFields } from './tracker-guards'
import { nextCardNumber } from './tracker-numbers'
import { obstaclesOf, obstacleFields, withObstacleIds } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { flagOf, valueOf } from './tracker-records'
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
 * Новая карточка - задача группы (без beforeId - в конец). Номер - следующий по всему аккаунту
 * (ADR 0229) и сразу, без связи с облаком тоже: совпадение с номером другой машины сведёт
 * healNumbers. Ждать может задачи, которые уже есть на доске, и обстоятельства словами (ADR 0274);
 * ждущая не рождается сделанной.
 */
export const createCard = (ctx: OpContext, tree: TrackerTree, op: CardCreate): string => {
  const { autoRun, obstacles = [], ...parsed } = cardFieldsOf(op.fields)
  const fields: Omit<CardRecordFields, 'title'> & Partial<CardRecordFields> = {
    ...EMPTY_CARD,
    ...parsed,
    ...timingOf({ due: null, repeat: null }, parsed, ctx.now),
  }

  // Повторяющаяся карточка сделанной не рождается: «сделано» у неё - сдвиг срока.
  if (fields.repeat) fields.done = false
  // Сделанная - уже не в работе (ADR 0158).
  if (fields.done) fields.doing = false

  const waiting = obstacleFields(null, withObstacleIds(null, obstacles), ctx.now)

  checkSize({ ...fields, ...waiting })
  openBranch(ctx, tree, op.groupId, 'group')
  assertBlockers(ctx, tree, null, fields.blockedBy)

  const waits =
    obstacles.some((one) => !one.done) ||
    fields.blockedBy.some((id) => {
      const one = tree.alive(id, 'card')

      return one !== undefined && !flagOf(one, 'done')
    })

  if ((fields.done || fields.doing) && waits) throw new TrackerError('blocked')

  const id = ctx.book.create('card', {
    ...fields,
    ...waiting,
    group: op.groupId,
    rank: slotBefore(ctx, tree.tasks(op.groupId), op.beforeId ?? null),
    number: nextCardNumber(ctx.book.records()),
    doneAt: fields.done ? ctx.now : null,
  })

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

  ctx.book.write(card.id, fields, true)
  // Без сценария запускать в срок нечего: отвязка выключает и запуск, если его не прислали.
  setAutoRun(ctx, card.id, autoRun ?? (fields.scenario === null ? false : undefined))

  if (done === undefined || done === flagOf(card, 'done')) return null
  if (done) return completeCard(ctx.book, tree, card, ctx.now)

  ctx.book.write(card.id, { done: false, doneAt: null, doneByRun: false }, true)

  return null
}

/**
 * Перенос карточки в группу (в ту же - смена порядка). Задачи, которые её ждут, остаются на своих
 * местах: они держатся за неё ожиданием, а не местом (ADR 0230). В колонку за день - со сроком на
 * этот день (dayFollower).
 */
export const moveCard = (ctx: OpContext, tree: TrackerTree, op: CardMove) => {
  const card = openBranch(ctx, tree, op.id, 'card')
  const followDay = dayFollower(ctx, tree, card)

  openBranch(ctx, tree, op.groupId, 'group')

  const list = tree.tasks(op.groupId).filter((one) => one.id !== card.id)

  ctx.book.write(card.id, { group: op.groupId, rank: slotBefore(ctx, list, op.beforeId) }, true)
  followDay(op.groupId)
}
