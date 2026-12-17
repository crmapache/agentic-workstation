import type { TFunction } from 'i18next'

import type { FleetFact, FleetAgentState } from '@agentic-workstation/feed-rules/agent-run'
import {
  agentEnd,
  errandText,
  fleetFacts,
  compactTokens,
  agentHeadShown,
} from '@agentic-workstation/feed-rules/agent-run'
import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import type { Fields } from '../Feed/Feed.utils'
import { flag, list, text, count, fields, actionOf, isFields } from '../Feed/Feed.utils'
import { durationText } from '../../../lib/time.utils'
import type { FleetView, FleetAgentView, FleetPhaseView } from './AgentRun.types'

/**
 * Субагент и флот workflow на телефоне - как карточка агента в панели IDE: правила общие
 * (feed-rules/agent-run), здесь - разбор провода и слова телефона. Провод читается осторожно:
 * поле, которого нет или оно не того типа, - пусто, а не падение экрана.
 */

const STATES: readonly FleetAgentState[] = ['queued', 'running', 'done', 'failed', 'skipped']

const stateOf = (value: string): FleetAgentState =>
  STATES.find((state) => state === value) ?? 'queued'

/** Число или null: «ещё идёт», «ещё в очереди». */
const maybe = (item: Fields, key: string): number | null => {
  const value = item[key]

  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Вызов субагента или флота: по виду действия или по задаче CLI (агент, поднятый скиллом, вызова
 * Task не имеет), у IDE постарше - по имени инструмента Claude Code.
 */
export const isAgentCall = (item: FeedItemWire): boolean => {
  const action = actionOf(item)
  const kind = text(fields(item, 'task') ?? {}, 'kind')

  if (kind === 'agent' || kind === 'workflow' || action?.['kind'] === 'agent') return true

  return !action && ['Task', 'Agent', 'Workflow'].includes(text(item, 'name'))
}

/** Флот workflow: по виду вызова (отчёта флота могло ещё не быть) или по задаче CLI. */
export const isWorkflowCall = (item: FeedItemWire): boolean =>
  actionOf(item)?.['workflow'] === true ||
  text(fields(item, 'task') ?? {}, 'kind') === 'workflow' ||
  (!actionOf(item) && text(item, 'name') === 'Workflow')

const agentOf = (value: Fields): FleetAgentView => ({
  index: count(value, 'index'),
  label: text(value, 'label'),
  state: stateOf(text(value, 'state')),
  agentId: text(value, 'agentId'),
  model: text(value, 'model'),
  durationMs: maybe(value, 'durationMs'),
  startedAt: maybe(value, 'startedAt'),
  tokens: count(value, 'tokens'),
  toolCalls: count(value, 'toolCalls'),
  attempt: count(value, 'attempt'),
  cached: flag(value, 'cached'),
  error: text(value, 'error'),
  prompt: text(value, 'prompt'),
  result: text(value, 'result'),
})

const phaseOf = (value: Fields, position: number): FleetPhaseView => ({
  key: String(maybe(value, 'index') ?? `loose-${position}`),
  title: text(value, 'title'),
  agents: list(value, 'agents').filter(isFields).map(agentOf),
})

/** Флот вызова по последнему отчёту CLI; null - не флот или отчёта ещё не было. */
export const fleetOf = (item: FeedItemWire): FleetView | null => {
  const fleet = fields(fields(item, 'task') ?? {}, 'fleet')

  if (!fleet) return null

  return {
    phases: list(fleet, 'phases').filter(isFields).map(phaseOf),
    log: list(fleet, 'log').filter((line): line is string => typeof line === 'string'),
    running: count(fleet, 'running'),
    done: count(fleet, 'done'),
    failed: count(fleet, 'failed'),
    total: count(fleet, 'total'),
  }
}

/** Агент флота по номеру - заново из отчёта: прогон продолжает отчитываться. */
export const fleetAgentAt = (fleet: FleetView | null, index: number): FleetAgentView | null =>
  fleet?.phases.flatMap((phase) => phase.agents).find((agent) => agent.index === index) ?? null

const factText = (t: TFunction, fact: FleetFact): string => {
  switch (fact.kind) {
    case 'attempt':
      return t('agentRun.attempt', { count: fact.count })
    case 'cached':
      return t('agentRun.cached')
    case 'duration':
      return durationText(t, fact.ms)
    case 'tokens':
      return compactTokens(fact.count)
    case 'tools':
      return t('agentRun.tools', { count: fact.count })
    case 'dropped':
      return t('agentRun.dropped')
    case 'queued':
      return t('agentRun.queued')
    case 'skipped':
      return t('agentRun.skipped')
    case 'error':
      return fact.text
  }
}

/** Факты агента флота через точку, как справа в строке окна; now - по часам IDE. */
export const factsText = (
  t: TFunction,
  agent: FleetAgentView,
  now: number,
  options: { dropped: boolean; withError: boolean },
): string =>
  fleetFacts(agent, now, options)
    .map((fact) => factText(t, fact))
    .join(' · ')

/** Модель ещё пишет этот вызов: инструмент не запущен, вход растёт по мере записи (ADR 0225). */
export const isDrafting = (item: FeedItemWire): boolean => fields(item, 'drafting') !== null

/**
 * Модель пишет вызов агента и за задание ещё не взялась: на месте поручения - подпись «пишется»,
 * как в строке окна IDE (feed-rules/agent-run).
 */
export const isAgentHeadWriting = (item: FeedItemWire): boolean =>
  !agentHeadShown({
    drafting: isDrafting(item),
    workflow: isWorkflowCall(item),
    prompt: text(actionOf(item) ?? {}, 'prompt') || text(fields(item, 'input') ?? {}, 'prompt'),
  })

/** Задание агента словами модели - коротко, как в карточке окна; у флота задания нет. */
export const errandOf = (item: FeedItemWire): string =>
  errandText(text(actionOf(item) ?? {}, 'prompt') || text(fields(item, 'input') ?? {}, 'prompt'))

/** Чем кончился агент, если не ответом, - строкой в конце; ответил - null. */
export const endNoteOf = (
  t: TFunction,
  item: FeedItemWire,
): { text: string; tone: 'dim' | 'bad' } | null => {
  const task = fields(item, 'task')
  const end = agentEnd(
    text(item, 'status'),
    text(item, 'closedReason') || null,
    (task && text(task, 'outcome')) || null,
  )

  if (!end) return null

  switch (end.kind) {
    case 'closed':
      return { text: t(`agentRun.closed.${end.reason}`), tone: end.tone }
    case 'failed':
      return { text: t('agentRun.failedBeforeFinishing'), tone: end.tone }
    case 'stopped':
      return { text: t('agentRun.stoppedBeforeFinishing'), tone: end.tone }
  }
}

/** Что агент вернул - его отчёт; пока он идёт, отчёта нет. */
export const reportOf = (item: FeedItemWire): string =>
  text(item, 'status') === 'running' ? '' : text(fields(item, 'result') ?? {}, 'text')

/**
 * Есть ли что раскрыть у вызова агента: задание, флот, отчёт или чем кончился. Нечего - строка не
 * раскрывается, как карточка в окне: вход вызова JSON-ом человеку ничего не говорит.
 */
export const hasAgentRun = (item: FeedItemWire): boolean => {
  const task = fields(item, 'task')

  return Boolean(
    errandOf(item) ||
    fleetOf(item) ||
    reportOf(item) ||
    agentEnd(
      text(item, 'status'),
      text(item, 'closedReason') || null,
      (task && text(task, 'outcome')) || null,
    ),
  )
}
