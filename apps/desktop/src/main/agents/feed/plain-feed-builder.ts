import type { ImageAttachment } from '@shared/conversation'
import type {
  FeedItem,
  NoticeCode,
  StopReason,
  NoticeExtra,
  ClosedReason,
  UserFeedItem,
  ShellFeedItem,
} from '@shared/conversation-feed'

import type { AgentFeedBuilder } from '../conversation/agent-parts'
import { FeedStore } from './feed-store'
import { toolTurnChanges } from './tool-turn-changes'
import { TurnTracker } from './turn-tracker'
import { WorkClock } from './work-clock'

/** Конец хода словами наследника: остановлен ли, с ошибкой ли и что сказать отметками. */
export type PlainTurnEnd = {
  interrupted: boolean
  isError: boolean
  notices: readonly (readonly [NoticeCode, string])[]
  /** Ход из повтора истории: времени у него нет, строка хода - без него, а не с нулём. */
  replayed?: boolean
}

/**
 * Общее у лент провайдеров, где ход ведёт ядро (Codex, открытые модели, агенты ACP; ADR 0083):
 * сообщение человека, вывод «!», отметки, начало, конец и обрыв хода, откат и страница истории.
 * Протокол - как растут элементы и чем кончился ход - у наследника: конец хода он называет
 * словами finishTurn, а текст, который держит сам, закрывает в closeText.
 */
export abstract class PlainFeedBuilder implements AgentFeedBuilder {
  protected readonly store = new FeedStore()
  readonly work = new WorkClock()
  protected readonly turns = new TurnTracker(this.store, toolTurnChanges)
  protected stopReason: StopReason | null = null
  protected turnStartedAt = 0
  private sequence = 0

  /** idPrefix - у страницы истории: её строки хода и отметки не совпадут с живыми. */
  constructor(
    protected readonly thumbnail: (image: ImageAttachment) => string,
    protected readonly now: () => number,
    private readonly idPrefix: string,
  ) {}

  get items(): readonly FeedItem[] {
    return this.store.items
  }

  /** Фоновой работы, переживающей ход, по умолчанию нет: у кого есть, тот скажет сам. */
  get hasBackgroundWork(): boolean {
    return false
  }

  get hasBackgroundCommands(): boolean {
    return false
  }

  get hasWakeup(): boolean {
    return false
  }

  addUserMessage(
    id: string,
    text: string,
    images: ImageAttachment[],
    steering: boolean,
    extra: Pick<UserFeedItem, 'draft' | 'editor' | 'auto' | 'voice'> = {},
  ): void {
    const time = this.now()

    this.closeText()
    if (!steering) this.work.begin(time)

    this.turns.begin(id, steering)
    this.store.put({
      kind: 'user',
      id,
      parentToolUseId: null,
      text,
      time,
      images: images.map((image) => ({ thumbnail: this.thumbnail(image) })),
      steering,
      ...extra,
    })
  }

  putShell(item: ShellFeedItem): void {
    this.store.put(item)
  }

  addNotice(code: NoticeCode, detail = '', extra: NoticeExtra = {}): void {
    this.closeText()
    this.store.put({
      kind: 'notice',
      id: this.nextId('notice'),
      parentToolUseId: null,
      code,
      detail,
      replayed: false,
      ...extra,
    })
  }

  turnStarted(): void {
    this.turnStartedAt = this.now()
    this.stopReason = null
  }

  noteStopped(reason: StopReason = 'you'): void {
    this.stopReason = reason
  }

  /** Ход оборвался без своего конца (процесс умер или его сняли). */
  abortTurn(code: NoticeCode, detail: string): void {
    this.closeOpenWork(code === 'interrupted' ? 'stopped' : 'exited', this.now())
    this.addNotice(
      code,
      this.stopReason === 'account' && code === 'interrupted' ? 'account' : detail,
    )
    this.stopReason = null
  }

  abortBackground(reason: ClosedReason = 'exited'): void {
    this.closeOpenWork(reason, this.now())
  }

  /** Откат разговора: сообщение и всё после него уходят из ленты. */
  truncateFrom(messageId: string): void {
    this.closeOpenWork('stopped', this.now())
    this.store.removeFrom(messageId)
    this.turns.afterTruncate()
  }

  /** Страница прошлых ходов - перед лентой; что уже стоит, не трогается. */
  prepend(items: readonly FeedItem[]): void {
    this.store.prepend(items)
  }

  /** Ход кончился: незаконченное закрыто, отметки наследника, строка хода с файлами. */
  protected finishTurn(end: PlainTurnEnd): void {
    const at = this.now()
    const interrupted = end.interrupted || this.stopReason !== null

    this.closeOpenWork(interrupted ? 'stopped' : 'turnEnded', at)
    for (const [code, detail] of end.notices) this.addNotice(code, detail)
    this.turns.finish({
      id: this.nextId('turn'),
      durationMs: end.replayed
        ? 0
        : (this.work.elapsed(at) ?? (this.turnStartedAt ? at - this.turnStartedAt : 0)),
      costUsd: 0,
      isError: end.isError,
      interrupted,
      ...(this.stopReason === 'account' && { forAccount: true }),
    })
    this.stopReason = null
  }

  /** Текст, который наследник держит растущим сам (у ACP - куски без id), - законченным. */
  protected closeText(): void {}

  /** Незаконченные вызовы - прерванными, текст, который ещё рос, - законченным. */
  protected closeOpenWork(reason: ClosedReason, at: number): void {
    this.closeText()

    for (const item of this.store.items) {
      if (item.kind === 'tool' && item.status === 'running') {
        this.store.put({ ...item, status: 'interrupted', closedReason: reason, endedAt: at })
      } else if ((item.kind === 'assistant' || item.kind === 'thinking') && item.streaming) {
        this.store.put({ ...item, streaming: false })
      }
    }
  }

  protected nextId(prefix: string): string {
    this.sequence += 1

    return `${this.idPrefix}${prefix}-${this.sequence}`
  }
}
