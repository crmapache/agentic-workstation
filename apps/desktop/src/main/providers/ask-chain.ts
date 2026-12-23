import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderId } from '@shared/providers'

import type { AskProvider } from './ask-provider'
import type { AskOnce } from './run-stream/ask-once'
import { jsonOf } from './run-stream/ask-once'

/** Вопрос цепочке: модель и усилие - у каждого звена свои, остальное одно на всех. */
export type ChainQuestion<T> = Omit<AskOnce, 'model' | 'effort' | 'schema'> & {
  schema: Record<string, unknown>
  /** Модель звена; нет - та, что выбрана в настройках (пустая - модель провайдера). */
  modelOf?: ((choice: AiChoice) => string) | undefined
  /** Разобрать ответ; null - не то, о чём спрашивали, вопрос уходит следующему. */
  read: (output: unknown) => T | null
  /** Чего в негодном ответе нет - словами для итога («the answer has no commit message»). */
  empty: string
}

export type ChainAnswer<T> = { value: T; by: ProviderId } | { refusals: string[] }

/**
 * Разовый вопрос цепочке «основной и запасные» из настроек (сообщение коммита - ADR 0099,
 * сортировка задач - ADR 0275): не ответил один (лимит, нет CLI, ошибка, негодный ответ) -
 * спрашивается следующий. Свои слова каждого отказа - для итога, если не ответил никто. Отменённый
 * вопрос к запасным не идёт: человеку ответ уже не нужен.
 */
export const askChain = async <T>(
  ask: AskProvider,
  chain: readonly AiChoice[],
  { modelOf, read, empty, ...question }: ChainQuestion<T>,
): Promise<ChainAnswer<T>> => {
  const refusals: string[] = []

  for (const choice of chain) {
    if (question.signal?.aborted) break

    // Свой срок у каждого звена, и на запуск его CLI тоже: зависший не съедает время запасных.
    const timeout = AbortSignal.timeout(question.timeoutMs)
    const answer = await ask(choice.provider, {
      ...question,
      signal: question.signal ? AbortSignal.any([question.signal, timeout]) : timeout,
      model: modelOf?.(choice) ?? choice.model,
      effort: choice.effort,
    })

    if ('error' in answer) {
      refusals.push(`${choice.provider}: ${answer.error}`)
      continue
    }

    const value = read(answer.output ?? jsonOf(answer.text))

    if (value !== null) return { value, by: choice.provider }

    refusals.push(`${choice.provider}: ${empty}`)
  }

  return { refusals }
}
