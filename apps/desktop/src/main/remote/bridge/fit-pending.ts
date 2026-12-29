import { ASK_TEXT_MAX } from '@shared/ask-text'

import type {
  RunWire,
  PendingWire,
  RunQuestionWire,
  ConversationWire,
} from '@agentic-workstation/remote-protocol/wire-types'

import type { Redact } from './fit'
import { sizeOf, cutStrings, BODY_BUDGET, redactStrings, STRING_LIMITS } from './fit'

/**
 * Вопрос к человеку по дороге на телефон (ADR 0307). Отвечают на него с телефона так же, как за
 * столом, поэтому он режется последним: сначала короче становится всё вокруг - очередь, слова
 * шагов, - и только потом сам вопрос. Урезанный получает явный флаг truncated: телефон говорит, что
 * показал не всё. Метки папок (redact) - не урезание.
 */

/** Как коротко резать сам вопрос: сначала столько, сколько IDE несёт просьбы целиком. */
const ASK_LIMITS = [ASK_TEXT_MAX, ...STRING_LIMITS] as const

const same = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second)

const cutAsk = <A extends { truncated: boolean }>(ask: A, limit: number): A => {
  const cut = cutStrings(ask, limit) as A

  return same(cut, ask) ? ask : { ...cut, truncated: true }
}

/**
 * Значение с вопросом в кадр: сколько можно вопроса, при нём - сколько можно остального. bare -
 * значение без вопроса, shapes - вопрос от целого к самому короткому. null - не влезает никак.
 */
const fitAsking = <T, A>(
  bare: T,
  shapes: readonly (A | null)[],
  put: (rest: T, ask: A | null) => T,
): T | null => {
  const rests = [bare, ...STRING_LIMITS.map((limit) => cutStrings(bare, limit) as T)].map(
    (rest) => ({ rest, size: sizeOf(rest) }),
  )

  for (const ask of shapes) {
    const size = sizeOf(ask)
    const found = rests.find((one) => one.size + size <= BODY_BUDGET)

    if (found) return put(found.rest, ask)
  }

  return null
}

/** Вопрос хода, не влезший и урезанным: только то, что нужно для ответа. */
const pendingStub = (pending: PendingWire): PendingWire => {
  switch (pending.kind) {
    case 'permission':
      return {
        kind: 'permission',
        requestId: pending.requestId,
        toolName: pending.toolName.slice(0, 200),
        description: '',
        reason: '',
        input: null,
        truncated: true,
        alwaysKind: pending.alwaysKind,
      }
    case 'question':
      return { kind: 'question', requestId: pending.requestId, questions: [], truncated: true }
    case 'plan':
      return { kind: 'plan', requestId: pending.requestId, plan: '', truncated: true }
  }
}

/** Состояние разговора в кадр; null - не влезает никак. */
export const fitConversation = (
  wire: ConversationWire,
  redact: Redact,
): ConversationWire | null => {
  const clean = redactStrings(wire, redact) as ConversationWire
  const { pending } = clean

  if (sizeOf(clean) <= BODY_BUDGET) return clean

  return fitAsking<ConversationWire, PendingWire>(
    { ...clean, pending: null },
    pending
      ? [pending, ...ASK_LIMITS.map((limit) => cutAsk(pending, limit)), pendingStub(pending)]
      : [null],
    (rest, ask) => ({ ...rest, pending: ask }),
  )
}

/** Прогон в кадр: вопрос головы с флагом, если его урезали; null - не влезает никак. */
export const fitRun = (wire: RunWire, redact: Redact): RunWire | null => {
  const clean = redactStrings(wire, redact) as RunWire
  const { question } = clean

  if (sizeOf(clean) <= BODY_BUDGET) return clean

  return fitAsking<RunWire, RunQuestionWire>(
    { ...clean, question: null },
    question ? [question, ...ASK_LIMITS.map((limit) => cutAsk(question, limit))] : [null],
    (rest, ask) => ({ ...rest, question: ask }),
  )
}
