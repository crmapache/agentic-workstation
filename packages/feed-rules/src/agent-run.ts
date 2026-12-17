/**
 * Субагент и флот workflow в ленте - правила, общие у окна IDE и телефона (ADR 0207): оборван ли
 * агент флота, какой точкой он стоит, какие факты о нём сказать, чем кончился вызов агента и
 * сколько задания показывать. Подписи и форматы времени - у сторон: правила отдают виды фактов.
 */

/** Агент флота: в очереди, работает, готов, упал, снят рукой. */
export type FleetAgentState = 'queued' | 'running' | 'done' | 'failed' | 'skipped'

/** Агент флота - то, что читают правила: поля отчёта CLI (workflow_progress). */
export type FleetAgentFields = {
  state: FleetAgentState
  /** Сколько шёл, когда кончил; null - ещё идёт или неизвестно. */
  durationMs: number | null
  /** Когда начал; null - ещё в очереди. */
  startedAt: number | null
  tokens: number
  toolCalls: number
  /** Попытка, если не первая; 0 - первая. */
  attempt: number
  /** Продолженный прогон отдал его из журнала, а не гонял заново. */
  cached: boolean
  error: string
}

/**
 * Оборван: прогон кончился, а последний отчёт всё ещё зовёт агента идущим или ждущим - процесс
 * ушёл, не попрощавшись. Такой не тикает и не светится работой.
 */
export const isDroppedAgent = (state: FleetAgentState, live: boolean): boolean =>
  !live && (state === 'running' || state === 'queued')

/** Точка агента флота: работает, готов, упал; ждущий, снятый и оборванный - тихие. */
export type FleetDot = 'running' | 'done' | 'crashed' | 'idle'

export const fleetDot = (state: FleetAgentState, dropped: boolean): FleetDot => {
  if (dropped) return 'idle'
  if (state === 'running') return 'running'
  if (state === 'done') return 'done'

  return state === 'failed' ? 'crashed' : 'idle'
}

/** Факт об агенте флота - сторона называет его своими словами. */
export type FleetFact =
  | { kind: 'attempt'; count: number }
  | { kind: 'cached' }
  | { kind: 'duration'; ms: number }
  | { kind: 'tokens'; count: number }
  | { kind: 'tools'; count: number }
  | { kind: 'dropped' }
  | { kind: 'queued' }
  | { kind: 'skipped' }
  | { kind: 'error'; text: string }

/**
 * Факты агента флота по порядку: попытка, кэш, время (идущий тикает от начала, оборванный - нет),
 * токены, вызовы, необычное. withError - причина падения: в окне агента она в теле, второй раз в
 * шапке не нужна.
 */
export const fleetFacts = (
  agent: FleetAgentFields,
  now: number,
  options: { dropped: boolean; withError: boolean },
): FleetFact[] => {
  const facts: FleetFact[] = []

  if (agent.attempt > 0) facts.push({ kind: 'attempt', count: agent.attempt })
  if (agent.cached) facts.push({ kind: 'cached' })
  if (agent.durationMs !== null) facts.push({ kind: 'duration', ms: agent.durationMs })
  else if (agent.startedAt !== null && !options.dropped) {
    facts.push({ kind: 'duration', ms: Math.max(0, now - agent.startedAt) })
  }

  if (agent.tokens > 0) facts.push({ kind: 'tokens', count: agent.tokens })
  if (agent.toolCalls > 0) facts.push({ kind: 'tools', count: agent.toolCalls })
  if (options.dropped) facts.push({ kind: 'dropped' })
  else if (agent.state === 'queued') facts.push({ kind: 'queued' })
  if (agent.state === 'skipped') facts.push({ kind: 'skipped' })
  if (agent.error && options.withError) facts.push({ kind: 'error', text: agent.error })

  return facts
}

/**
 * Токены коротко, как в строке агента: «850», «4.2k», «42k», «1.3M», «3.0B» - итог очереди
 * сценариев набирает миллиарды, и «3018.5M» читалось бы хуже.
 */
export const compactTokens = (tokens: number): string => {
  if (tokens < 1000) return String(tokens)
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(tokens < 10_000 ? 1 : 0)}k`
  if (tokens < 1_000_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`

  return `${(tokens / 1_000_000_000).toFixed(1)}B`
}

/**
 * Сколько задания агента показывать (как в ACC): промпт пишется для машины и бывает сколь угодно
 * длинным, а суть поручения всегда в начале.
 */
export const PROMPT_SHOWN_CHARS = 4_000

/** Задание агента для карточки: как написано, но не длиннее предела. */
export const errandText = (prompt: string): string => {
  const trimmed = prompt.trim()

  return trimmed.length > PROMPT_SHOWN_CHARS ? `${trimmed.slice(0, PROMPT_SHOWN_CHARS)}…` : trimmed
}

/** Вызов агента, как его видят правила строки: пишется ли он ещё, флот ли и сколько задания. */
export type AgentCallFields = { drafting: boolean; workflow: boolean; prompt: string }

/**
 * Показывать ли тип и поручение у вызова агента (ADR 0225). Пока модель пишет вызов, она пишет
 * поручение и тип первыми, а задание последним, десяток секунд. Тип и поручение встают вместе,
 * когда она взялась за задание: иначе тип, пришедший вслед за поручением, сдвигал бы его, и
 * строка прыгала. До того на их месте - подпись «пишется». Дописанный вызов - всегда; у флота
 * задания нет, его имя встаёт, как только написано.
 */
export const agentHeadShown = ({ drafting, workflow, prompt }: AgentCallFields): boolean =>
  !drafting || workflow || prompt !== ''

/** Почему вызов агента закрыт без ответа (ClosedReason ленты IDE). */
export const CLOSED_REASONS = [
  'replay',
  'exited',
  'stopped',
  'turnEnded',
  'untracked',
  'restarted',
] as const

export type ClosedReason = (typeof CLOSED_REASONS)[number]

/** Чем кончился агент, если не ответом; tone dim - не беда (запись не сохранила конец). */
export type AgentEnd =
  | { kind: 'closed'; reason: ClosedReason; tone: 'dim' | 'bad' }
  | { kind: 'failed'; tone: 'bad' }
  | { kind: 'stopped'; tone: 'bad' }

const isClosedReason = (value: string | null): value is ClosedReason =>
  CLOSED_REASONS.some((reason) => reason === value)

/**
 * Чем кончился агент, если не ответом: закрыт без ответа (процесс умер, ход кончился, транскрипт
 * молчит) - причиной; упал или остановлен - так и сказано. Убитый агент без этой строки выглядел бы
 * точь-в-точь как закончивший, с обрывком отчёта на месте. outcome - итог задачи CLI.
 */
export const agentEnd = (
  status: string,
  closedReason: string | null,
  outcome: string | null,
): AgentEnd | null => {
  if (status === 'interrupted' && isClosedReason(closedReason)) {
    const quiet = closedReason === 'replay' || closedReason === 'untracked'

    return { kind: 'closed', reason: closedReason, tone: quiet ? 'dim' : 'bad' }
  }

  if (outcome === 'failed') return { kind: 'failed', tone: 'bad' }
  if (outcome === 'stopped' || status === 'interrupted') return { kind: 'stopped', tone: 'bad' }

  return null
}
