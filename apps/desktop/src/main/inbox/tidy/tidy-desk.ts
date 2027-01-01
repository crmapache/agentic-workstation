import type { InboxItem } from '@shared/inbox'
import { canTidy } from '@shared/inbox'
import type { InboxTidy } from '@shared/inbox-tidy'
import type { ServiceAi } from '@shared/service-ai'
import { HOUR_MS, MINUTE_MS } from '@shared/time-units'

import type { AskProvider } from '../../providers/ask-provider'
import { judgingModel } from '../../service-ai/service-ai-model'
import { jsonOf } from '../../providers/run-stream/ask-once'
import type { TidyPlace, TidyVerdict } from './tidy-prompt'
import { tidyPrompt, verdictsOf, TIDY_SCHEMA } from './tidy-prompt'

/** Тридцать уведомлений Sonnet разбирает за 11 секунд; запас - длинной ленте и локальной модели. */
const ASK_MS = 5 * MINUTE_MS

/** Сколько уведомлений в одном вопросе: длиннее модель начинает терять строки ответа. */
export const TIDY_BATCH = 80

/** Сколько стоит итог с «Undo», если его не закрыли: завтра он уже ничего не говорит. */
const RESULT_MS = HOUR_MS

/** Закрыть уборкой: причина и показ, о котором судила модель. */
export type TidyClear = { reason: string; arrivedAt: number }

export type TidyDeskHost = {
  items: () => readonly InboxItem[]
  /** Закрыть уборкой то, что с вопроса не поменялось; ответ - что закрылось. */
  clear: (chosen: ReadonlyMap<string, TidyClear>) => string[]
  /** Вернуть закрытое уборкой; keep - следующая уборка его не тронет. */
  putBack: (ids: readonly string[], keep: boolean) => void
  /** Состояние уборки поменялось: окну и телефону - новая лента. */
  changed: () => void
  ask: AskProvider
  /** Кто делает служебную работу: Settings → AI. */
  choice: () => ServiceAi
  /** Пустая своя папка вопроса: без хуков и правил чужого проекта. */
  cwd: string
  place: () => TidyPlace
}

/** Уборка, о которой сейчас говорит плашка; у законченной - что она закрыла. */
type Current =
  | { state: 'working'; stop: AbortController }
  | { state: 'done'; cleared: readonly string[] }
  | Extract<InboxTidy, { state: 'failed' }>

/** Что модель ответила о пачке: решения или слова отказа. */
type Asked = { verdicts: Map<string, TidyVerdict> } | { refusal: string }

const batchesOf = (items: readonly InboxItem[]): InboxItem[][] =>
  Array.from({ length: Math.ceil(items.length / TIDY_BATCH) }, (_, index) =>
    items.slice(index * TIDY_BATCH, (index + 1) * TIDY_BATCH),
  )

/**
 * Уборка ленты уведомлений ИИ (ADR 0290): одна на IDE, идёт в фоне. Модель решает только о том, что
 * закрывать можно (`canTidy`), и только по показанному ей: уведомление, которое сменилось, пока она
 * думала, остаётся. Лента меняется разом, после ответа обо всех: отказ и отмена её не трогают.
 */
export class InboxTidyDesk {
  private current: Current | null = null
  private expiry: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly host: TidyDeskHost) {}

  view(): InboxTidy | null {
    const { current } = this

    if (current?.state === 'working') return { state: 'working' }
    if (current?.state !== 'done') return current

    const cleared = new Set(current.cleared)

    return {
      state: 'done',
      cleared: cleared.size,
      canUndo: this.host.items().some((item) => cleared.has(item.id) && item.tidied !== null),
    }
  }

  /** Начать; идущую второе нажатие (окно и телефон разом) не повторяет. */
  start(): void {
    if (this.current?.state === 'working') return

    const stop = new AbortController()

    this.put({ state: 'working', stop })
    void this.run(stop)
  }

  /** Отменить идущую или убрать итог и отказ. */
  drop(): void {
    if (!this.current) return
    if (this.current.state === 'working') this.current.stop.abort()

    this.put(null)
  }

  /** Вернуть всё, что закрыла последняя уборка. */
  undo(): void {
    if (this.current?.state !== 'done') return

    const { cleared } = this.current

    this.put(null)
    this.host.putBack(cleared, false)
  }

  /** Выход из IDE: вопрос модели гаснет. */
  stop(): void {
    if (this.current?.state === 'working') this.current.stop.abort()
    if (this.expiry) clearTimeout(this.expiry)
  }

  private async run(stop: AbortController): Promise<void> {
    const items = this.host.items().filter(canTidy)
    let next: Current

    try {
      next = await this.judge(items, stop.signal)
    } catch (error) {
      console.warn('[inbox] уборка уведомлений упала:', error)
      next = { state: 'failed', error: 'failed', detail: '' }
    }

    // Отменили, пока модель думала, - плашки уже нет, и трогать ленту нельзя.
    if (!stop.signal.aborted) this.put(next)
  }

  private async judge(items: readonly InboxItem[], signal: AbortSignal): Promise<Current> {
    const chosen = new Map<string, TidyClear>()

    for (const batch of batchesOf(items)) {
      const answer = await this.askAbout(batch, signal)

      if ('refusal' in answer) {
        return { state: 'failed', error: 'noAnswer', detail: answer.refusal }
      }

      for (const { id, arrivedAt } of batch) {
        const verdict = answer.verdicts.get(id)

        if (verdict?.clear) chosen.set(id, { reason: verdict.why, arrivedAt })
      }
    }

    return { state: 'done', cleared: signal.aborted ? [] : this.host.clear(chosen) }
  }

  private async askAbout(batch: readonly InboxItem[], signal: AbortSignal): Promise<Asked> {
    const choice = this.host.choice()
    const answer = await this.host.ask(choice.provider, {
      prompt: tidyPrompt(batch, this.host.place()),
      schema: TIDY_SCHEMA,
      model: judgingModel(choice),
      effort: 'low',
      cwd: this.host.cwd,
      // Уведомления - со всех проектов: вопрос не от имени одного из них.
      projectPath: null,
      timeoutMs: ASK_MS,
      signal: AbortSignal.any([signal, AbortSignal.timeout(ASK_MS)]),
    })

    if ('error' in answer) return { refusal: answer.error }

    const verdicts = verdictsOf(answer.output ?? jsonOf(answer.text), batch)

    return verdicts ? { verdicts } : { refusal: 'The answer is not about these notifications.' }
  }

  private put(next: Current | null): void {
    if (this.expiry) clearTimeout(this.expiry)

    this.expiry = next?.state === 'done' ? setTimeout(() => this.drop(), RESULT_MS) : null
    this.expiry?.unref()
    this.current = next
    this.host.changed()
  }
}
