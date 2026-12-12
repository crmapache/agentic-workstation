import type { HarnessCard, HarnessLanguage, HarnessSyncFailure } from '@shared/harness'
import type { ServiceAi } from '@shared/service-ai'

import {
  BATCH_CHARS,
  BATCH_ITEMS,
  BATCH_ASK_MS,
  SYNC_PARALLEL,
  ITEM_CONTENT_MAX,
} from '../harness.constants'
import type { AskProvider } from '../../providers/ask-provider'
import { jsonOf } from '../../providers/run-stream/ask-once'
import type { CardSubject } from './card-prompt'
import { cardsOf, cardsPrompt, CARDS_SCHEMA } from './card-prompt'

/** Работа Sync: ключ карточки и элемент, по которому её писать (один на ключ). */
export type CardJob = { key: string; subject: CardSubject }

/** Чем кончился Sync: сколько пачек не вышло и почему (первая причина). */
export type SyncOutcome = { failed: number; failure: HarnessSyncFailure | null }

/** Пачки по числу элементов и знаков: большой файл инструкций не тянет за собой десяток соседей. */
export const batchesOf = (jobs: readonly CardJob[]): CardJob[][] => {
  const batches: CardJob[][] = []
  let current: CardJob[] = []
  let chars = 0

  for (const job of jobs) {
    const size = Math.min(job.subject.content.length, ITEM_CONTENT_MAX)

    if (current.length >= BATCH_ITEMS || (current.length > 0 && chars + size > BATCH_CHARS)) {
      batches.push(current)
      current = []
      chars = 0
    }

    current.push(job)
    chars += size
  }

  if (current.length) batches.push(current)

  return batches
}

/**
 * Модель служебной работы для карточек: выбранная в Settings → AI, а у Claude Code без выбора -
 * Sonnet: карточку читает человек, и Haiku пишет её заметно суше.
 */
const modelOf = (choice: ServiceAi): string =>
  choice.model || (choice.provider === 'claude' ? 'sonnet' : '')

export type SyncHost = {
  ask: AskProvider
  choice: () => ServiceAi
  /** Пустая своя папка вопроса: без хуков и правил чужого проекта. */
  cwd: string
  /** Готовые карточки пачки: ключ → карточка. Зовётся после каждой пачки. */
  onCards: (cards: ReadonlyMap<string, HarnessCard>) => void
}

/**
 * Описать работы пачками у провайдера служебной работы (ADR 0185), по SYNC_PARALLEL разом.
 * Пачка без ответа - отказ пачки, остальные идут: половина карточек лучше, чем ни одной.
 */
export const describe = async (
  host: SyncHost,
  jobs: readonly CardJob[],
  language: HarnessLanguage,
  signal: AbortSignal,
): Promise<SyncOutcome> => {
  const queue = batchesOf(jobs)
  const outcome: SyncOutcome = { failed: 0, failure: null }
  const fail = (failure: HarnessSyncFailure) => {
    outcome.failed += 1
    outcome.failure ??= failure
  }
  const runOne = async (batch: CardJob[]) => {
    const choice = host.choice()
    const answer = await host.ask(choice.provider, {
      prompt: cardsPrompt(
        batch.map((job) => job.subject),
        language,
      ),
      schema: CARDS_SCHEMA,
      model: modelOf(choice),
      effort: 'low',
      cwd: host.cwd,
      timeoutMs: BATCH_ASK_MS,
      signal: AbortSignal.any([signal, AbortSignal.timeout(BATCH_ASK_MS)]),
    })

    if ('error' in answer) {
      if (!signal.aborted) console.warn('[harness] a batch of cards failed:', answer.error)

      return fail('provider')
    }

    const cards = cardsOf(answer.output ?? jsonOf(answer.text), batch.length)
    const done = new Map<string, HarnessCard>()

    batch.forEach((job, at) => {
      const card = cards.get(at + 1)

      if (card) done.set(job.key, card)
    })

    if (done.size < batch.length) fail('answer')
    if (done.size) host.onCards(done)
  }
  const worker = async () => {
    for (let batch = queue.shift(); batch && !signal.aborted; batch = queue.shift()) {
      await runOne(batch)
    }
  }

  await Promise.all(Array.from({ length: SYNC_PARALLEL }, worker))

  return outcome
}
