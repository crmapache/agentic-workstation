import { randomUUID } from 'node:crypto'

import type { AiWriting } from '@shared/ai-writing'

/** Чем кончилась одна попытка: встало (написано и сохранено), отменили или отказ. */
export type WritingResult<Failure> = { done: true } | { cancelled: true } | { failure: Failure }

export type AiWritingsHost<Ask, Failure> = {
  /**
   * Написать и сохранить. alive - спросить перед сохранением: плашку, которую человек убрал, пока
   * ИИ писал, сохранять нельзя, даже если ответ модели уже пришёл.
   */
  write: (id: string, ask: Ask, alive: () => boolean) => Promise<WritingResult<Failure>>
  /** Погасить вопрос модели по номеру письма. */
  cancel: (id: string) => void
  /** Отказ, которым становится исключение посреди письма, - а не вечное «пишет». */
  crashed: Failure
  onChange: (writings: AiWriting<Ask, Failure>[]) => void
  now: () => number
}

/**
 * Плашки работы ИИ в фоне (ADR 0213), общие у заданий и сценариев: окно закрылось, в списке
 * стоит плашка с отменой, написанное сохраняет хозяин. Итог кладётся, только если плашка всё та
 * же: отменённую человек уже убрал. Повтор - только после отказа, второй вопрос модели на идущее
 * письмо не задаётся. Держатся в памяти: вопрос модели гаснет вместе с IDE, и после перезапуска
 * ждать нечего.
 */
export class AiWritings<Ask extends object, Failure> {
  private readonly writings = new Map<string, AiWriting<Ask, Failure>>()

  constructor(private readonly host: AiWritingsHost<Ask, Failure>) {}

  view(): AiWriting<Ask, Failure>[] {
    return [...this.writings.values()]
  }

  start(ask: Ask): AiWriting<Ask, Failure>[] {
    this.put({ ...ask, id: randomUUID(), since: this.host.now(), failure: null })

    return this.view()
  }

  retry(id: string): AiWriting<Ask, Failure>[] {
    const writing = this.writings.get(id)

    if (writing?.failure) this.put({ ...writing, since: this.host.now(), failure: null })

    return this.view()
  }

  /** Отменить идущее (вопрос модели гаснет) или убрать отказ. */
  drop(id: string): AiWriting<Ask, Failure>[] {
    if (this.writings.delete(id)) {
      this.host.cancel(id)
      this.changed()
    }

    return this.view()
  }

  /** Выход из IDE: вопросы модели гаснут, плашки - вместе с памятью. */
  stopAll(): void {
    for (const id of this.writings.keys()) this.host.cancel(id)
    this.writings.clear()
  }

  private put(writing: AiWriting<Ask, Failure>): void {
    this.writings.set(writing.id, writing)
    this.changed()
    void this.run(writing)
  }

  private async run(writing: AiWriting<Ask, Failure>): Promise<void> {
    const current = () => this.writings.get(writing.id) === writing
    let result: WritingResult<Failure>

    try {
      result = await this.host.write(writing.id, writing, current)
    } catch (error) {
      console.warn('[ai-writings] письмо ИИ упало:', error)
      result = { failure: this.host.crashed }
    }

    // Убрали, пока писал, - итог никому не нужен; сохранённое к этому моменту уже на диске.
    if (!current()) return

    if ('failure' in result) {
      this.writings.set(writing.id, { ...writing, failure: result.failure })
      this.changed()
    } else {
      this.writings.delete(writing.id)
      this.changed()
    }
  }

  private changed(): void {
    this.host.onChange(this.view())
  }
}
