import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderId } from '@shared/providers'

import type { ClaudeService } from '../../claude/claude-service'
import { askStructured } from '../../claude/structured-ask'
import type { ScenarioProvider } from '../../providers/scenario-provider'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { CALENDAR_AI_SCHEMA } from './calendar-ai-schema'

/** Один вопрос провайдеру: кто, что, где и сколько ждать. */
export type CalendarAsk = {
  choice: AiChoice
  prompt: string
  cwd: string
  timeoutMs: number
  signal: AbortSignal
}

/** Ответ провайдера по схеме или сбой; missing - самого провайдера нет (CLI, фоновый режим). */
export type CalendarAnswer = { output: unknown } | { error: string; missing: boolean }

/** Claude Code: разовый вопрос со схемой, шлюз - файлом конфига с допуском. */
export const askClaudeCalendar = async (
  claude: ClaudeService,
  ask: CalendarAsk,
  mcpConfig: string,
  mcpTools: readonly string[],
): Promise<CalendarAnswer> => {
  const cli = await claude.cli.locate()

  if (!cli) return { error: 'Claude Code is not found.', missing: true }

  const result = await askStructured(
    { ...cli, env: claude.accounts.envFor(cli.env) },
    {
      prompt: ask.prompt,
      schema: CALENDAR_AI_SCHEMA,
      tools: [],
      ...(ask.choice.model && { model: ask.choice.model }),
      ...(ask.choice.effort && { effort: ask.choice.effort }),
      mcpConfig,
      mcpTools,
      cwd: ask.cwd,
      timeoutMs: ask.timeoutMs,
      signal: ask.signal,
    },
  )

  if ('output' in result) return { output: result.output }

  console.warn('[calendar] Claude не прочитал календарь:', result.failure, result.detail)

  return { error: result.detail || result.failure, missing: false }
}

/** Остальные провайдеры: их разовый прогон, шлюз - серверами и ключом в памяти. */
export const askRunnerCalendar = async (
  runners: ReadonlyMap<ProviderId, ScenarioProvider>,
  ask: CalendarAsk,
  gateway: GatewayLaunch,
): Promise<CalendarAnswer> => {
  const { provider } = ask.choice
  const askOnce = runners.get(provider)?.askOnce

  if (!askOnce) return { error: `${provider} cannot read in the background.`, missing: true }

  const result = await askOnce({
    prompt: ask.prompt,
    schema: CALENDAR_AI_SCHEMA,
    model: ask.choice.model,
    effort: ask.choice.effort,
    cwd: ask.cwd,
    timeoutMs: ask.timeoutMs,
    signal: ask.signal,
    gateway,
  })

  if ('error' in result) {
    console.warn(`[calendar] ${provider} не прочитал календарь:`, result.error)

    return { error: result.error, missing: false }
  }

  return result.output === null ? { error: 'not JSON', missing: false } : { output: result.output }
}
