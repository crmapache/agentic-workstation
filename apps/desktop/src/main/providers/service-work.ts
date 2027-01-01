import { join } from 'node:path'

import type { ProviderId } from '@shared/providers'
import type { ServiceAi } from '@shared/service-ai'
import { MINUTE_MS, SECOND_MS } from '@shared/time-units'

import type { ClaudeService } from '../claude/claude-service'
import { lookPrompt, judgePrompt, LOOK_SCHEMA, JUDGE_SCHEMA } from '../goals/goal-briefing'
import type { GoalChecker } from '../goals/goal-watch'
import type { AuthorAnswer, TaskAuthorHost } from '../tasks/task-author'
import type { ScenarioProvider } from './scenario-provider'
import { claudeWorkModels } from './claude/claude-work-models'
import type { AskOnce, AskOnceResult } from './run-stream/ask-once'

/** Проверки - секунды; взгляд с вебом и коннекторами - дольше, но не бесконечно. */
const JUDGE_MS = 2 * MINUTE_MS
const LOOK_MS = 5 * MINUTE_MS
/** Черновик задания - один ответ модели: дольше трёх минут ждать незачем. */
const AUTHOR_MS = 3 * MINUTE_MS
/** Насколько свой таймер провайдера позже сигнала автора. */
const CLI_GRACE_MS = 5 * SECOND_MS

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/**
 * Модель служебной работы у провайдера по выбору в Settings → AI (пусто - не выбрана): у
 * Claude Code свои умолчания у работ (claude-work-models.ts), у остальных - модель провайдера.
 */
export type WorkModels = { check: (chosen: string) => string; author: (chosen: string) => string }

/** Модель - та, что выбрана; не выбрана - провайдер берёт свою по умолчанию. */
const CHOSEN_MODELS: WorkModels = { check: (model) => model, author: (model) => model }

/** Модели служебных работ по провайдеру: новый провайдер без записи не соберётся (ADR 0093). */
export const workModels = (claude: ClaudeService): Record<ProviderId, WorkModels> => ({
  claude: claudeWorkModels(claude),
  codex: CHOSEN_MODELS,
  opencode: CHOSEN_MODELS,
  kimi: CHOSEN_MODELS,
  antigravity: CHOSEN_MODELS,
})

/** Что служебной работе нужно от IDE: настройка Settings → AI и исполнители провайдеров. */
export type ServiceWorkHost = {
  setting: () => ServiceAi
  runner: (id: ProviderId) => ScenarioProvider | null
  /** Модели работ по провайдеру - исчерпывающей таблицей (ADR 0093). */
  models: Record<ProviderId, WorkModels>
  dataDir: string
}

/**
 * Разовый вопрос провайдера служебной работы (Settings → AI). Провайдер без исполнителя
 * (Antigravity, ADR 0094) - отказ словами, а не исключение.
 */
const serviceAsk =
  (host: ServiceWorkHost) =>
  (ask: AskOnce): Promise<AskOnceResult> => {
    const { provider } = host.setting()
    const askOnce = host.runner(provider)?.askOnce

    return askOnce
      ? askOnce(ask)
      : Promise.resolve({ error: `${provider} does not answer outside its chat.` })
  }

/** Модели работ провайдера, который сейчас делает служебную работу. */
const modelsOf = (host: ServiceWorkHost) => {
  const { provider, model } = host.setting()

  return { check: host.models[provider].check(model), author: host.models[provider].author(model) }
}

/** Отказ вопроса - словами для истории сторожа, с ценой, если провайдер её назвал. */
const failed = (answer: AskOnceResult) => ({
  error: 'error' in answer ? answer.error : 'no answer',
  costUsd: answer.costUsd ?? 0,
})

/**
 * Проверки поручений (ADR 0080) у провайдера из Settings → AI: судья - без инструментов, взгляд
 * - с вебом и инструментами чтения коннекторов проекта поимённо. Цену называет только Claude
 * Code: у остальных проверка стоит ноль в бюджете поручения.
 */
export const serviceGoalChecks = (
  host: ServiceWorkHost,
  readTools: (projectPath: string) => string[],
): GoalChecker => {
  const ask = serviceAsk(host)
  const base = (
    projectPath: string,
    signal: AbortSignal,
  ): Pick<AskOnce, 'model' | 'effort' | 'cwd' | 'projectPath' | 'signal'> => ({
    model: modelsOf(host).check,
    effort: 'low',
    cwd: join(host.dataDir, 'goal-checks'),
    projectPath,
    signal,
  })

  return {
    judge: async (input, signal) => {
      const answer = await ask({
        ...base(input.projectPath, signal),
        prompt: judgePrompt(input),
        schema: JUDGE_SCHEMA,
        timeoutMs: JUDGE_MS,
      })

      return 'output' in answer && isRecord(answer.output)
        ? {
            relevant: answer.output['relevant'] === true,
            summary: words(answer.output['summary']),
            costUsd: answer.costUsd ?? 0,
          }
        : failed(answer)
    },
    look: async (input, signal) => {
      const answer = await ask({
        ...base(input.projectPath, signal),
        prompt: lookPrompt(input),
        schema: LOOK_SCHEMA,
        timeoutMs: LOOK_MS,
        tools: {
          web: true,
          mcp: { projectPath: input.projectPath, tools: readTools(input.projectPath) },
        },
      })

      return 'output' in answer && isRecord(answer.output)
        ? {
            changed: answer.output['changed'] === true,
            seen: words(answer.output['seen']),
            summary: words(answer.output['summary']),
            costUsd: answer.costUsd ?? 0,
          }
        : failed(answer)
    },
  }
}

/**
 * Вопрос автора заданий у провайдера служебной работы. Свой таймер провайдера - чуть позже
 * сигнала: истёкшее время узнаётся по сигналу и говорится «не успел», а не обрывом процесса без
 * ответа. Нет Claude Code - свой код noClaude: окно показывает его отдельно.
 */
export const serviceAuthorAsk =
  (host: ServiceWorkHost): TaskAuthorHost['ask'] =>
  async (prompt, schema, signal, projectPath): Promise<AuthorAnswer> => {
    const timeout = AbortSignal.timeout(AUTHOR_MS)
    const answer = await serviceAsk(host)({
      prompt,
      schema: schema as Record<string, unknown>,
      model: modelsOf(host).author,
      effort: 'medium',
      cwd: join(host.dataDir, 'task-author'),
      projectPath,
      timeoutMs: AUTHOR_MS + CLI_GRACE_MS,
      signal: AbortSignal.any([signal, timeout]),
    })

    if ('output' in answer && answer.output !== null) return { output: answer.output }
    if (signal.aborted) return { failure: 'cancelled', detail: '' }
    if (timeout.aborted) return { failure: 'timeout', detail: '' }
    if ('missing' in answer && answer.missing) return { failure: 'noClaude', detail: '' }

    return {
      failure: 'failed',
      detail: 'error' in answer ? answer.error : 'The answer is not JSON.',
    }
  }
