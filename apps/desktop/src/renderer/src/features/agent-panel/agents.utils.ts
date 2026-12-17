import type { TFunction } from 'i18next'

import type { Conversation } from '@shared/conversation'
import type { CliTask, FeedItem, FleetAgent, ToolFeedItem } from '@shared/conversation-feed'

import type { FleetFact } from '@agentic-workstation/feed-rules/agent-run'
import {
  fleetDot,
  fleetFacts,
  agentHeadShown,
  isDroppedAgent,
} from '@agentic-workstation/feed-rules/agent-run'

import { MAX_JOURNAL_STEPS, COMMAND_OUTCOME_KEYS } from './agents.constants'
import { toolKind } from './feed-rows.utils'
import { formatTokens, formatDuration } from './panel.utils'
import type { SelectedStream, StreamSelection } from './streams.types'
import type { DotState } from './StatusDot/StatusDot.types'
import { worksOnItsOwn } from './StatusDot/StatusDot.utils'

/** Вызов субагента или флота - по виду действия - или агент, поднятый скиллом. */
export const isAgentCall = (item: FeedItem): item is ToolFeedItem =>
  item.kind === 'tool' &&
  (item.action.kind === 'agent' || item.task?.kind === 'agent' || item.task?.kind === 'workflow')

/** Флот workflow, а не один агент: отчёт флота мог ещё не прийти, вид вызова - уже есть. */
export const isWorkflow = (tool: ToolFeedItem): boolean =>
  (tool.action.kind === 'agent' && tool.action.workflow) || tool.task?.kind === 'workflow'

/**
 * Агент верхнего уровня разговора, который ещё работает. Вызов, который модель пишет, - ещё не
 * агент: его не ждут и чипа у него нет (ADR 0225).
 */
const isLiveAgent = (item: FeedItem): boolean =>
  item.parentToolUseId === null && isAgentCall(item) && item.status === 'running' && !item.drafting

/**
 * Сколько субагентов ещё работает - для «Waiting for N subagents». Фоновые команды не в
 * счёт: у них свой чип над лентой.
 */
export const pendingAgents = (items: readonly FeedItem[]): number =>
  items.filter(isLiveAgent).length

/** Агенты для чипов потоков: идущие и тот, что сейчас открыт (даже кончившийся). */
export const streamAgents = (items: readonly FeedItem[], selected: string | null): ToolFeedItem[] =>
  items.filter(
    (item): item is ToolFeedItem =>
      isAgentCall(item) && (isLiveAgent(item) || item.id === selected),
  )

/**
 * Фоновые команды Bash и наблюдатели Monitor, которые ещё идут: чип с крестиком, пока процесс
 * жив. Наблюдатель - та же команда в фоне, только каждая её строка будит агента.
 */
export const runningCommands = (items: readonly FeedItem[]): ToolFeedItem[] =>
  items.filter(
    (item): item is ToolFeedItem =>
      item.kind === 'tool' &&
      (item.task?.kind === 'command' || item.task?.kind === 'monitor') &&
      item.task.outcome === null,
  )

/** Будильники агента, которые ещё не сработали: чип со временем, пока их держит процесс. */
export const pendingWakeups = (items: readonly FeedItem[]): ToolFeedItem[] =>
  items.filter(
    (item): item is ToolFeedItem =>
      item.kind === 'tool' && item.task?.kind === 'wakeup' && item.task.outcome === null,
  )

/**
 * Идёт ли в разговоре хоть что-то: модель работает сама (ход и фон, который её разбудит) или
 * жива фоновая команда или наблюдатель - и тогда, когда точка вкладки зовёт человека вопросом.
 * Нет - всё стоит до слова человека.
 */
export const isAnythingRunning = (conversation: Conversation, items: readonly FeedItem[]) =>
  worksOnItsOwn(conversation) || runningCommands(items).length > 0

/**
 * Как назвать агента: тип субагента, у флота - имя прогона. Не известен (Codex, вызов пишется) -
 * пусто: запасное слово повторило бы плашку рядом - «Agent agent» (ADR 0225).
 */
export const agentType = (tool: ToolFeedItem): string =>
  tool.action.kind === 'agent' ? tool.action.agent : ''

/** Чем занят агент: описание из вызова, иначе из события CLI. */
export const agentDescription = (tool: ToolFeedItem): string =>
  (tool.action.kind === 'agent' && tool.action.description) || tool.task?.activity || ''

/** Задание агента из вида действия вызова; не агент - пусто. */
export const agentPrompt = (tool: ToolFeedItem): string =>
  tool.action.kind === 'agent' ? tool.action.prompt : ''

/**
 * Шапка строки агента: тип и поручение, когда их пора показать (feed-rules/agent-run), а пока
 * модель пишет вызов и ни того, ни другого нет, - writing: на их месте подпись «пишется».
 */
export const agentHead = (tool: ToolFeedItem) => {
  const shown = agentHeadShown({
    drafting: Boolean(tool.drafting),
    workflow: isWorkflow(tool),
    prompt: agentPrompt(tool),
  })
  const type = shown ? agentType(tool) : ''
  const description = shown ? agentDescription(tool) : ''

  return { type, description, writing: Boolean(tool.drafting) && !type && !description }
}

/** Сколько шёл вызов к моменту now: до конца или, пока идёт, до сейчас. 0 - неизвестно. */
export const elapsedMs = (tool: ToolFeedItem, now: number): number => {
  if (!tool.startedAt) return 0
  if (tool.endedAt) return Math.max(0, tool.endedAt - tool.startedAt)

  return tool.status === 'running' ? Math.max(0, now - tool.startedAt) : 0
}

/** Доля законченных агентов флота, проценты; у обычного агента её нет - null. */
export const fleetPercent = (tool: ToolFeedItem): number | null => {
  const fleet = tool.task?.fleet

  return fleet && fleet.total > 0 ? Math.round((fleet.done / fleet.total) * 100) : null
}

/**
 * Шаги агента для журнала: его вызовы, мысли и реплики, без служебных вызовов. Срезаны
 * до последних MAX_JOURNAL_STEPS - сколько срезано, говорится строкой сверху.
 */
export const journalSteps = (children: readonly FeedItem[]) => {
  const steps = children.filter(
    (step) =>
      (step.kind === 'tool' && toolKind(step.action) !== 'hidden') ||
      step.kind === 'thinking' ||
      step.kind === 'assistant',
  )
  const trimmed = Math.max(0, steps.length - MAX_JOURNAL_STEPS)

  return { steps: trimmed > 0 ? steps.slice(trimmed) : steps, trimmed }
}

/** Агент флота по месту (карточка и номер) - заново из ленты: прогон продолжает отчитываться. */
export const fleetAgentOf = (
  items: readonly FeedItem[],
  itemId: string,
  index: number,
): { agent: FleetAgent; live: boolean } | null => {
  const card = items.find(
    (item): item is ToolFeedItem => item.kind === 'tool' && item.id === itemId,
  )
  const agent = card?.task?.fleet?.phases
    .flatMap((phase) => phase.agents)
    .find((one) => one.index === index)

  return card && agent ? { agent, live: card.status === 'running' } : null
}

/**
 * Оборван: прогон кончился, а последний отчёт всё ещё зовёт агента идущим или ждущим
 * (feed-rules/agent-run, одно правило с телефоном).
 */
export const isDropped = (agent: FleetAgent, live: boolean): boolean =>
  isDroppedAgent(agent.state, live)

/** Факт агента флота словами окна. */
const factText = (t: TFunction, fact: FleetFact): string => {
  switch (fact.kind) {
    case 'attempt':
      return t('agentPanel.agents.fleet.attempt', { count: fact.count })
    case 'cached':
      return t('agentPanel.agents.fleet.cached')
    case 'duration':
      return formatDuration(fact.ms)
    case 'tokens':
      return formatTokens(fact.count)
    case 'tools':
      return t('agentPanel.agents.fleet.tools', { count: fact.count })
    case 'dropped':
      return t('agentPanel.agents.fleet.dropped')
    case 'queued':
      return t('agentPanel.agents.fleet.queued')
    case 'skipped':
      return t('agentPanel.agents.fleet.skipped')
    case 'error':
      return fact.text
  }
}

/**
 * Факты агента флота справа в строке и в шапке его окна: попытка, кэш, время, токены,
 * вызовы, необычное (feed-rules/agent-run). withError - причина падения (в окне она в теле).
 */
export const fleetAgentFacts = (
  t: TFunction,
  agent: FleetAgent,
  now: number,
  options: { dropped: boolean; withError: boolean },
): string =>
  fleetFacts(agent, now, options)
    .map((fact) => factText(t, fact))
    .join(' · ')

/**
 * Чем кончилась фоновая команда - строкой для её карточки: «Background command failed
 * after 5m 02s.» Ещё идёт - null.
 */
export const commandEndText = (t: TFunction, task: CliTask): string | null => {
  if (task.kind !== 'command' || task.outcome === null) return null

  const outcome = t(COMMAND_OUTCOME_KEYS[task.outcome])
  const ran = task.startedAt && task.endedAt ? task.endedAt - task.startedAt : 0

  return ran > 0
    ? t('agentPanel.agents.commandEnded', { outcome, duration: formatDuration(ran) })
    : t('agentPanel.agents.commandEndedNoTime', { outcome })
}

/**
 * Что показывать вместо ленты по выбору и ленте как она есть: окно агента флота важнее
 * потока под ним. Вызов пропал (откат, /clear) - выбор не в счёт, видна лента.
 */
export const selectedStreamOf = (
  selection: StreamSelection | undefined,
  items: readonly FeedItem[],
): SelectedStream | null => {
  const has = (id: string) => items.some((item) => item.id === id && isAgentCall(item))
  const fleet = selection?.fleet

  if (fleet && fleetAgentOf(items, fleet.itemId, fleet.index)) {
    return { kind: 'fleetAgent', itemId: fleet.itemId, index: fleet.index }
  }

  const stream = selection?.stream

  return stream && has(stream) ? { kind: 'agent', itemId: stream } : null
}

/** Точка агента флота: работает, готов, упал; ждущий, снятый и оборванный - серые. */
export const fleetDotState = (agent: FleetAgent, dropped: boolean): DotState =>
  fleetDot(agent.state, dropped)

/** Точка агента на чипе: идёт, готов, упал; прерванный и отказанный - серые. */
export const agentDotState = (tool: ToolFeedItem): DotState => {
  if (tool.status === 'running') return 'running'
  if (tool.status === 'done') return 'done'

  return tool.status === 'error' ? 'crashed' : 'idle'
}
