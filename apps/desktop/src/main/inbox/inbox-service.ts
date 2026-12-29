import type {
  InboxItem,
  InboxState,
  InboxRating,
  InboxOutcome,
  InboxActRequest,
  InboxProgressState,
  InboxReminderRequest,
} from '@shared/inbox'
import { canTidy, isInboxAsking } from '@shared/inbox'
import type { Task, TaskRun } from '@shared/tasks'

import type { JsonFile } from '../storage/json-file'
import type { TaskInboxPort } from '../tasks/task-service'
import type { CardAsk } from '../scenarios/engine/run-mail'
import type { InboxCards } from './inbox-cards'
import {
  askItem,
  blankItem,
  budgetItem,
  finishItem,
  goalWaitsItem,
  checkFailedItem,
  checkRecoveredItem,
} from './inbox-items'
import { BODY_MAX, TITLE_MAX } from './inbox-notice'
import { InboxPress } from './inbox-press'
import type { InboxRoutes } from './inbox-press'
import {
  itemOf,
  tidyItem,
  closeItem,
  keyedPost,
  isFromChat,
  pruneItems,
  putBackItem,
  settleStale,
} from './inbox-rules'
import type { RatingBook } from './ratings/rating-book'
import type { TidyClear, InboxTidyDesk } from './tidy/tidy-desk'

export type { ChatOrigin, InboxRoutes } from './inbox-press'

export type StoredInbox = { items: InboxItem[] }

export type InboxEvents = {
  onState: (state: InboxState) => void
  /** Уведомление стало видно (новое или пришёл срок): окну - карточка и звук, ОС - баннер. */
  onArrived: (item: InboxItem) => void
}

const DISMISSED_QUESTION = 'The person dismissed this without an answer.'

/**
 * Уведомления IDE (ADR 0069): одна лента на IDE, файлом `inbox.json` в userData. Вопросы и
 * итоги прогонов заданий приходят сами (TaskInboxPort), сообщения и напоминания - от ИИ через
 * коннектор уведомлений; кнопка уводит ответ туда, откуда пришло уведомление.
 */
export class InboxService implements TaskInboxPort {
  /** Ставит связка: прогоны заданий и разговоры поднимаются раньше уведомлений. */
  routes: InboxRoutes | null = null
  /** Синк всех календарей, кнопкой карточки календаря; ставит календарь при старте (ADR 0116). */
  calendarSync: (() => void) | null = null
  /** Карточки трекера кнопок open и run (ADR 0243); ставит связка, когда поднялся трекер. */
  cards: InboxCards | null = null
  /** Уборка ленты ИИ (ADR 0290); ставит связка, когда поднялось всё, откуда она берёт факты. */
  tidy: InboxTidyDesk | null = null
  /** Журнал оценок человека (ADR 0308): переживает очистку ленты; ставит связка сразу после ленты. */
  ratings: RatingBook | null = null
  /** Вопросы, ответа на которые ждёт сам вызов (хранилище, ADR 0168): id → ответ. */
  private readonly holds = new Map<string, (choice: string | null) => void>()
  private readonly press: InboxPress

  private constructor(
    private readonly file: JsonFile<StoredInbox>,
    private readonly events: InboxEvents,
    private items: InboxItem[],
  ) {
    this.press = new InboxPress({
      item: (id) => this.items.find((one) => one.id === id),
      view: () => this.view(),
      close: (id, outcome) => this.close(id, outcome),
      withdrew: (id) =>
        this.update(
          (one) => one.id === id,
          (one) => ({ ...one, outcome: 'withdrawn' }),
        ),
      markRead: (ids) => this.markRead(ids),
      dismiss: (ids) => this.dismiss(ids),
      progress: (id, state, runId) => this.progress(id, state, runId),
      routes: () => this.routes,
      cards: () => this.cards,
      calendarSync: () => this.calendarSync,
      held: (id) => this.holds.get(id),
    })
  }

  static async load(file: JsonFile<StoredInbox>, events: InboxEvents): Promise<InboxService> {
    const raw = (await file.read()) as { items?: unknown } | null
    const now = Date.now()
    const items = (
      Array.isArray(raw?.items) ? raw.items.flatMap((one) => itemOf(one) ?? []) : []
    ).map((item) => settleStale(item, now))

    return new InboxService(file, events, pruneItems(items, now))
  }

  view(): InboxState {
    return { items: this.items, tidy: this.tidy?.view() ?? null }
  }

  all(): readonly InboxItem[] {
    return this.items
  }

  /**
   * Новое уведомление; со сроком в будущем - ждёт своего такта. С ключом (ADR 0243) встаёт на
   * место прежнего с тем же ключом в том же проекте (`keyedPost`); то же самое, что уже на виду, -
   * без нового звука и баннера.
   */
  post(item: InboxItem): InboxItem {
    const now = Date.now()
    const { posted, replaced, same } = keyedPost(this.items, item, now)

    this.items = pruneItems([posted, ...this.items.filter((one) => one.id !== replaced)], now)
    this.changed()

    if (posted.arrivedAt && !same) this.events.onArrived(posted)

    return posted
  }

  /**
   * Такт: пришёл срок напоминаний - они становятся видны. И то, чей срок пришёл, пока IDE была
   * закрыта: оно ещё не показано (arrivedAt 0) и покажется сейчас, один раз.
   */
  tick(): void {
    const now = Date.now()
    const due = this.items.filter(
      (item) => item.doneAt === 0 && item.arrivedAt === 0 && item.deliverAt <= now,
    )

    if (due.length === 0) return

    const ids = new Set(due.map((item) => item.id))

    this.update(
      (item) => ids.has(item.id),
      (item) => ({ ...item, arrivedAt: now }),
    )

    for (const item of this.items.filter((one) => ids.has(one.id))) this.events.onArrived(item)
  }

  /**
   * Вопрос с кнопками allow и deny, ответа которого ждёт сам вызов в главном процессе: ИИ хочет
   * подставить секрет хранилища. Ответ - value нажатой allow; deny, крестик и отмена вызова -
   * null. У вопроса есть requestId: после перезапуска IDE он закроется как снятый.
   */
  hold(item: InboxItem, signal: AbortSignal): Promise<string | null> {
    return new Promise((resolve) => {
      const posted = this.post(item)
      const finish = (choice: string | null) => {
        this.holds.delete(posted.id)
        signal.removeEventListener('abort', abort)
        resolve(choice)
      }
      const abort = () => {
        this.close(posted.id, 'withdrawn')
        finish(null)
      }

      this.holds.set(posted.id, finish)

      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, { once: true })
    })
  }

  asked(run: TaskRun, ask: CardAsk): void {
    this.post(askItem(run, ask))
  }

  withdrawn(run: TaskRun, requestId: string): void {
    this.update(
      (item) =>
        item.origin.kind === 'task' && item.origin.runId === run.id && item.requestId === requestId,
      (item) => closeItem(item, 'withdrawn', Date.now()),
    )
  }

  finished(run: TaskRun, task: Task | undefined): void {
    const item = finishItem(run, task)

    if (item) this.post(item)
  }

  goalWaits(run: TaskRun): void {
    this.post(goalWaitsItem(run))
  }

  checkFailed(task: Task, detail: string): void {
    this.post(checkFailedItem(task, detail))
  }

  checkRecovered(task: Task): void {
    this.post(checkRecoveredItem(task))
  }

  budgetReached(task: Task): void {
    this.post(budgetItem(task))
  }

  /** Ход запуска, начатого кнопкой run (ADR 0243): поставлено, идёт, итог. */
  progress(itemId: string, state: InboxProgressState, runId: string): void {
    this.update(
      (item) => item.id === itemId,
      (item) => ({
        ...item,
        progress: { state, runId: runId || item.progress?.runId || '', at: Date.now() },
      }),
    )
  }

  markRead(ids: readonly string[]): InboxState {
    const now = Date.now()

    this.update(
      (item) => ids.includes(item.id) && item.readAt === 0 && item.arrivedAt > 0,
      (item) => ({ ...item, readAt: now }),
    )

    return this.view()
  }

  /**
   * Оценка человека (ADR 0308): на само уведомление - её показывает карточка - и в журнал, который
   * потом читает ИИ. Оценил - значит, видел: прочитано. Ещё не показанное не оценивается.
   */
  rate(itemId: string, rating: InboxRating | null): InboxState {
    const item = this.items.find((one) => one.id === itemId && one.arrivedAt > 0)

    if (item && item.rating !== rating) {
      const now = Date.now()
      const rated: InboxItem = { ...item, rating, readAt: item.readAt || now }

      this.update(
        (one) => one === item,
        () => rated,
      )
      this.ratings?.note(rated, now)
    }

    return this.view()
  }

  /** Закрыть; вопрос прогона при этом отклоняется - иначе прогон ждал бы вечно. */
  dismiss(ids: readonly string[]): InboxOutcome {
    for (const item of this.items.filter((one) => ids.includes(one.id) && one.doneAt === 0)) {
      // Сначала закрыть: прогон снимает вопрос сразу, и «вопрос снят» встало бы первым.
      this.close(item.id, 'dismissed')
      this.holds.get(item.id)?.(null)

      if (isInboxAsking(item) && item.origin.kind === 'task') {
        this.routes?.tasks.answer(item.origin.runId, item.requestId, {
          kind: 'deny',
          message: DISMISSED_QUESTION,
        })
      }
    }

    return { ok: true, state: this.view() }
  }

  clearDone(): InboxState {
    this.items = this.items.filter((item) => item.doneAt === 0)
    this.changed()

    return this.view()
  }

  /** Разговор панели удалён насовсем (ADR 0155): его уведомления и их оценки уходят - в них его слова. */
  forgetChat(chat: Parameters<typeof isFromChat>[1]): void {
    this.ratings?.forgetChat(chat)

    const kept = this.items.filter((item) => !isFromChat(item, chat))

    if (kept.length === this.items.length) return

    this.items = kept
    this.changed()
  }

  remind(request: InboxReminderRequest): InboxOutcome {
    const title = request.title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)

    if (!title) return { ok: false, code: 'noTitle' }
    if (!Number.isFinite(request.deliverAt) || request.deliverAt <= Date.now()) {
      return { ok: false, code: 'badTime' }
    }

    this.post(
      blankItem({
        kind: 'reminder',
        title,
        body: request.body.trim().slice(0, BODY_MAX),
        deliverAt: request.deliverAt,
      }),
    )

    return { ok: true, state: this.view() }
  }

  /** Нажатие кнопки (InboxPress): ответ туда, откуда уведомление пришло. */
  act(request: InboxActRequest): Promise<InboxOutcome> {
    return this.press.act(request)
  }

  /** Закрыть уведомление словом, если оно ещё открыто. */
  close(itemId: string, outcome: string): void {
    this.update(
      (item) => item.id === itemId,
      (item) => closeItem(item, outcome, Date.now()),
    )
  }

  /**
   * Закрыть решённое уборкой ИИ (ADR 0290): только то, что ей по-прежнему можно и что с её вопроса не
   * показали заново, - о новом модель не судила. Ответ - что закрылось.
   */
  tidyAway(chosen: ReadonlyMap<string, TidyClear>): string[] {
    const now = Date.now()
    const isChosen = (item: InboxItem) =>
      canTidy(item) && chosen.get(item.id)?.arrivedAt === item.arrivedAt
    const ids = this.items.filter(isChosen).map((item) => item.id)

    this.update(isChosen, (item) => tidyItem(item, chosen.get(item.id)?.reason ?? '', now))

    return ids
  }

  /** Вернуть закрытое уборкой; keep - вернул человек поштучно, и следующая его не тронет. */
  putBack(ids: readonly string[], keep: boolean): InboxState {
    this.update(
      (item) => ids.includes(item.id),
      (item) => putBackItem(item, keep),
    )

    return this.view()
  }

  /** Окну и телефону - лента с новым состоянием уборки; на диск оно не идёт. */
  announce(): void {
    this.events.onState(this.view())
  }

  private update(match: (item: InboxItem) => boolean, edit: (item: InboxItem) => InboxItem) {
    let touched = false

    this.items = this.items.map((item) => {
      if (!match(item)) return item

      const next = edit(item)

      touched ||= next !== item

      return next
    })

    if (touched) this.changed()
  }

  private changed() {
    const snapshot: StoredInbox = { items: this.items }

    this.file
      .write(snapshot)
      .catch((error: unknown) => console.warn('[inbox] уведомления не записались:', error))
    this.announce()
  }
}
