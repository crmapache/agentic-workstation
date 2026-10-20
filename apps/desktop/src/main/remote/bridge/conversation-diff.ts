import type { Conversation, PendingRequest } from '@shared/claude'

import {
  askResolved,
  modeMessage,
  modelMessage,
  planResolved,
  queueMessage,
  effortMessage,
  processExited,
  statusMessage,
  contextMessage,
  fastModeMessage,
  permissionTarget,
  permissionMessage,
  carryOnWaitMessage,
  permissionResolved,
} from './shell-messages'
import type { PermissionOutcome } from './shell-messages'

/** Повод позвать телефон: как NotificationReasons в ACC. */
export type PushReason = 'permission' | 'question' | 'plan' | 'trouble' | 'rateLimit'

/** Чем решился вопрос - если решился через дверь, которую видно (окно или телефон). */
export type Decision =
  | { kind: 'permission'; outcome: PermissionOutcome }
  | { kind: 'plan'; approved: boolean }
  | { kind: 'question'; outcome: 'answered' | 'dismissed' }

/** Что разговор показывал в прошлый раз - чтобы сказать телефону только перемены. */
export type Seen = {
  running: boolean
  held: ReadonlyMap<string, PendingRequest>
  queue: string
  context: string
  model: string
  effort: string
  mode: string
  outcome: Conversation['outcome']
  awaits: string
  title: string
  /** Попросили ли быстрый режим: '' - не просили ни разу, 'on' или 'off'. */
  fast: string
  /** План продолжения работы на экране (until и guess), '' - плана нет. */
  carryOn: string
  /** Когда разговор последний раз сменил «что делает» (мс): «working · 2m 40s» на телефоне. */
  changedAt: number
}

export type DiffResult = {
  seen: Seen
  /** В журнал: телефон восстановит по ним ленту. */
  journal: string[]
  /** Только сейчас: очередь, модель, усилие, режим, быстрый режим - их отдаёт и догонка. */
  live: string[]
  pushes: { reason: PushReason; target: string }[]
  /** Список разговоров на телефоне надо прислать заново. */
  inventory: boolean
}

export const blankSeen = (): Seen => ({
  running: false,
  held: new Map(),
  queue: '',
  context: '',
  model: '',
  effort: '',
  mode: '',
  outcome: 'none',
  awaits: '',
  title: '',
  fast: '',
  carryOn: '',
  changedAt: 0,
})

/** Вопрос, на котором стоит разговор, словом телефона: perm, ask, plan. */
export const awaitsOf = (pending: PendingRequest | null): string =>
  pending ? ({ permission: 'perm', question: 'ask', plan: 'plan' } as const)[pending.kind] : ''

const resolvedMessage = (wire: string, pending: PendingRequest, decision: Decision | undefined) => {
  if (pending.kind === 'permission') {
    return permissionResolved(
      wire,
      pending.requestId,
      decision?.kind === 'permission' ? decision.outcome : 'withdrawn',
    )
  }

  if (pending.kind === 'plan') {
    const outcome =
      decision?.kind === 'plan' ? (decision.approved ? 'approve' : 'keepPlanning') : 'withdrawn'

    return planResolved(wire, pending.toolUseId, outcome)
  }

  // Отказ на вопросе с вариантами - «отвечу в чате»: карточку закрыл человек, а не агент.
  const asked =
    decision?.kind === 'question' ? decision.outcome : decision ? 'dismissed' : 'withdrawn'

  return askResolved(wire, pending.toolUseId, asked)
}

const pushOf = (pending: PendingRequest): { reason: PushReason; target: string } =>
  pending.kind === 'permission'
    ? { reason: 'permission', target: permissionTarget(pending.toolName, pending.input) }
    : { reason: pending.kind, target: '' }

/**
 * Перемены разговора словами протокола панели ACC: ход пошёл или встал, вопрос появился
 * или решился, очередь, окно контекста, модель. held - вопросы разговора целиком (у
 * окна в состоянии только первый). quiet - первый взгляд: перемены сказать, но звать
 * телефон не за что, это не новость.
 */
export const diffConversation = (input: {
  wire: string
  previous: Seen
  meta: Conversation
  held: readonly PendingRequest[]
  decisions: ReadonlyMap<string, Decision>
  now: number
  quiet: boolean
}): DiffResult => {
  const { wire, previous, meta, held, decisions, now } = input
  const journal: string[] = []
  const live: string[] = []
  const pushes: DiffResult['pushes'] = []
  const running = meta.status !== 'idle'
  const current = new Map(held.map((pending) => [pending.requestId, pending]))

  for (const [requestId, pending] of previous.held) {
    if (!current.has(requestId))
      journal.push(resolvedMessage(wire, pending, decisions.get(requestId)))
  }

  if (running !== previous.running) journal.push(statusMessage(wire, running))

  for (const [requestId, pending] of current) {
    if (previous.held.has(requestId)) continue
    if (pending.kind === 'permission') journal.push(permissionMessage(wire, pending))
    if (!input.quiet) pushes.push(pushOf(pending))
  }

  const context =
    meta.usage.contextWindow > 0 ? `${meta.usage.contextTokens}/${meta.usage.contextWindow}` : ''

  if (context && context !== previous.context) {
    journal.push(contextMessage(wire, meta.usage.contextTokens, meta.usage.contextWindow))
  }

  const carryOn = meta.carryOn ? `${meta.carryOn.until}:${meta.carryOn.guess}` : ''

  if (carryOn !== previous.carryOn) journal.push(carryOnWaitMessage(wire, meta.carryOn ?? null))

  if (meta.outcome === 'crashed' && previous.outcome !== 'crashed') {
    journal.push(processExited(wire, 1))
    if (!input.quiet) pushes.push({ reason: 'trouble', target: '' })
  }

  const queue = JSON.stringify(meta.queue.map((item) => [item.id, item.text, item.imageCount]))
  const model = meta.model ?? meta.activeModel ?? ''
  const effort = meta.effort ?? ''
  const fast = meta.fastMode === undefined ? '' : meta.fastMode ? 'on' : 'off'

  if (queue !== previous.queue) live.push(queueMessage(wire, meta.queue))
  if (model && model !== previous.model) live.push(modelMessage(wire, model))
  if (effort && effort !== previous.effort) live.push(effortMessage(wire, effort))
  if (meta.permissionMode !== previous.mode) live.push(modeMessage(wire, meta.permissionMode))
  if (fast && fast !== previous.fast) live.push(fastModeMessage(wire, fast === 'on'))

  const awaits = awaitsOf(held[0] ?? null)
  const moved = running !== previous.running || awaits !== previous.awaits
  const seen: Seen = {
    running,
    held: current,
    queue,
    context,
    model,
    effort,
    mode: meta.permissionMode,
    outcome: meta.outcome,
    awaits,
    title: meta.title,
    fast,
    carryOn,
    changedAt: moved ? now : previous.changedAt,
  }

  return {
    seen,
    journal,
    live,
    pushes,
    inventory: moved || meta.title !== previous.title || meta.outcome !== previous.outcome,
  }
}

/** Что сказать подключившемуся сверх журнала: очередь и выбранное в разговоре сейчас. */
export const currentFacts = (wire: string, seen: Seen, meta: Conversation): string[] => [
  ...(meta.queue.length > 0 ? [queueMessage(wire, meta.queue)] : []),
  ...(seen.model ? [modelMessage(wire, seen.model)] : []),
  ...(seen.effort ? [effortMessage(wire, seen.effort)] : []),
  ...(seen.mode ? [modeMessage(wire, seen.mode)] : []),
]
