import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderId } from '@shared/providers'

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

/**
 * Вопрос провайдеру, выбранному для чтения календаря: его разовый прогон с допуском шлюза
 * (ключ в памяти). Провайдера нет (CLI не найден, без исполнителя) - missing.
 */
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
    projectPath: null,
    timeoutMs: ask.timeoutMs,
    signal: ask.signal,
    gateway,
  })

  if ('error' in result) {
    console.warn(`[calendar] ${provider} не прочитал календарь:`, result.error)

    return { error: result.error, missing: result.missing ?? false }
  }

  return result.output === null ? { error: 'not JSON', missing: false } : { output: result.output }
}
