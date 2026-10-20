import type { AsideExchange } from '@shared/claude-panel'
import type { RewindScope, RewindOutcome, RewindPreview } from '@shared/claude-rewind'

import type { CliMessage } from '../../claude/cli/cli-messages'
import { ASIDE_TEXT_LIMIT, ASIDE_HISTORY_SENT } from '../../claude/panel/panel.constants'
import type { AsideEnding } from '../../claude/panel/side-question'

/**
 * Ответы телефону на служебное поверх разговора - вопрос сбоку и откат - словами панели ACC
 * (SideQuestion.answerJson, Rewind.previewJson и outcomeJson там). Уходят тому, кто спросил,
 * а не всем: цепочка /btw и диалог отката живут на его экране.
 */

const numberOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

/** Конец вопроса сбоку: ответ, заглушка CLI, отмена или отказ с причиной. */
export const sideAnswerMessage = (sessionId: string, id: string, ending: AsideEnding): string => {
  const base = { type: 'sideAnswer', sessionId, id }

  switch (ending.state) {
    case 'answered':
      return JSON.stringify({
        ...base,
        outcome: 'answered',
        text: ending.text,
        ...(ending.notice && { notice: ending.notice }),
      })
    case 'empty':
      return JSON.stringify({
        ...base,
        outcome: 'empty',
        ...(ending.text && { text: ending.text }),
      })
    case 'cancelled':
      return JSON.stringify({ ...base, outcome: 'cancelled' })
    case 'failed':
      return JSON.stringify({
        ...base,
        outcome: 'failed',
        reason: ending.failure,
        message: ending.message,
      })
  }
}

/** Строка прогресса CLI (started, api_retry) - полями протокола, со счётчиками самого CLI. */
export const sideProgressMessage = (sessionId: string, id: string, line: CliMessage): string => {
  const attempt = numberOf(line['attempt'])
  const maxRetries = numberOf(line['max_retries'])
  const delayMs = numberOf(line['retry_delay_ms'])
  const errorStatus = numberOf(line['error_status'])

  return JSON.stringify({
    type: 'sideProgress',
    sessionId,
    id,
    status: typeof line['status'] === 'string' ? line['status'] : '',
    ...(attempt !== undefined && { attempt }),
    ...(maxRetries !== undefined && { maxRetries }),
    ...(delayMs !== undefined && { delayMs }),
    ...(errorStatus !== undefined && { errorStatus }),
  })
}

/**
 * Прошлые ответы цепочки телефона (SideQuestion.historyOf в ACC): только с вопросом и
 * ответом, последние десять. Модели они нужны как контекст, а не как правда - но отказ
 * CLI или пустой вопрос в них не попадают.
 */
export const phoneSideHistory = (value: unknown): AsideExchange[] =>
  (Array.isArray(value) ? value : [])
    .flatMap((item: unknown): AsideExchange[] => {
      const { question, response, notice } = (item ?? {}) as Record<string, unknown>

      if (typeof question !== 'string' || typeof response !== 'string') return []
      if (!question.trim() || !response.trim()) return []

      return [
        {
          id: '',
          question: question.slice(0, ASIDE_TEXT_LIMIT),
          askedAt: 0,
          state: 'answered',
          text: response.slice(0, ASIDE_TEXT_LIMIT),
          notice: typeof notice === 'string' ? notice.slice(0, ASIDE_TEXT_LIMIT) : '',
          failure: null,
          message: '',
          retry: null,
        },
      ]
    })
    .slice(-ASIDE_HISTORY_SENT)

/** Что тронет откат кода - ответ диалогу отката того, кто его открыл. */
export const rewindPreviewMessage = (sessionId: string, uuid: string, code: RewindPreview) =>
  JSON.stringify({ type: 'rewindPreview', sessionId, uuid, code })

/**
 * Итог отката нажавшему: сообщение вернётся в его поле (prefill). files - что вышло с
 * кодом: не просили, вернулся или нет (detail - слова CLI).
 */
export const rewindOutcomeMessage = (
  sessionId: string,
  uuid: string,
  scope: RewindScope,
  outcome: RewindOutcome,
): string => {
  const base = { type: 'rewindOutcome', sessionId, uuid }

  if (!outcome.rewound) {
    return JSON.stringify({
      ...base,
      ok: false,
      reason: outcome.reason,
      ...(outcome.detail && { detail: outcome.detail }),
    })
  }

  const files =
    scope === 'conversation' ? 'skipped' : outcome.filesFailed === null ? 'restored' : 'failed'

  return JSON.stringify({
    ...base,
    ok: true,
    conversation: scope !== 'code',
    prefill: outcome.prefill,
    files,
    ...(outcome.filesFailed && { detail: outcome.filesFailed }),
  })
}

/** Отказ кода у форка «в новой вкладке» - в ленту родителя кодом, который телефон переводит. */
export const forkCodeError = (outcome: Extract<RewindOutcome, { rewound: false }>): string =>
  `FORK_CODE|${outcome.reason}|${outcome.detail}`
