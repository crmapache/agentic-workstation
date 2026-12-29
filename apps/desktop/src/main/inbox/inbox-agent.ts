import { basename } from 'node:path'

import type { InboxItem, InboxLevel, InboxOrigin, InboxItemState } from '@shared/inbox'
import { inboxStateOf } from '@shared/inbox'
import type { NoticeProject } from '@shared/notice-facts'
import { noticeIdOf, noticeLink } from '@shared/notice-link'
import { RATING_WORDS } from '@shared/notice-words'

import type { InboxCards } from './inbox-cards'
import { blankItem } from './inbox-items'
import { noticeOf, NoticeError } from './inbox-notice'
import type { NoticeButton, NoticeTargets } from './inbox-notice'
import { DONE_KEPT } from './inbox-rules'
import type { InboxService } from './inbox-service'
import { noticeView } from './inbox-view'
import type { RatingBook } from './ratings/rating-book'
import { ratingsView } from './ratings/rating-view'
import type { RatingQuery } from './ratings/rating-view'

const STARTING = 'Notifications are still starting. Try again in a moment.'

/** Кто зовёт инструмент: проект процесса и разговор (вкладка панели или сессия прогона). */
export type AgentCaller = { projectPath: string; conversationId: string | null }

/** Чей разговор: прогон задания, вкладка панели или ничей; source - подпись уведомления. */
export type AgentOrigin = { origin: InboxOrigin; source: string }

export type AgentNotice = {
  title: string
  body: string
  level: InboxLevel
  at: string
  buttons: NoticeButton[]
  key: string
}

/** Цели кнопок run и open (ADR 0243): задания и карточки, которые видит проект уведомления. */
export type AgentTargets = {
  task: (taskId: string) => { projectPath: string } | undefined
  cards: () => InboxCards | null
}

/**
 * Проекты IDE глазами разговора (ADR 0256): имя, как во вкладке, и видны ли уведомления чужого
 * проекта - свои разговору видны всегда.
 */
export type AgentProjects = {
  nameOf: (projectPath: string) => string
  isSeen: (projectPath: string) => boolean
}

/** Что ИИ видит о своих уведомлениях: list_notifications. */
export type AgentListed = {
  id: string
  link: string
  key?: string
  title: string
  state: InboxItemState
  deliverAt: string
  outcome: string
  /** Как оценил человек (ADR 0308); нет поля - не оценил. */
  rated?: string
}

/**
 * Уведомления от ИИ: инструменты коннектора уведомлений зовут это, а не сервис напрямую. Чьё
 * уведомление - решает разговор, приславший его: только туда кнопка ответа вернёт нажатие.
 * В списке и отменяются только уведомления своего проекта; по ссылке и среди оценённых читается
 * любое, чей проект разговору виден (ADR 0256, 0308).
 */
export class InboxAgent {
  constructor(
    private readonly inbox: InboxService,
    private readonly originOf: (caller: AgentCaller) => AgentOrigin,
    /** Прогон задания прислал уведомление: его отчёт о конце не нужен. */
    private readonly noted: (origin: InboxOrigin) => void,
    private readonly targets: AgentTargets,
    private readonly projects: AgentProjects,
  ) {}

  /** Цели кнопок - только своего проекта: чужое задание и чужая карточка не запускаются. */
  private targetsOf(projectPath: string): NoticeTargets {
    return {
      task: (taskId) => this.targets.task(taskId)?.projectPath === projectPath,
      card: (reference) => this.targets.cards()?.idIn(reference, projectPath) ?? null,
    }
  }

  post(caller: AgentCaller, notice: AgentNotice): { id: string; deliverAt: string; note: string } {
    const { origin, source } = this.originOf(caller)
    const now = Date.now()
    const checked = noticeOf(
      notice,
      origin.kind !== 'none',
      this.targetsOf(caller.projectPath),
      now,
    )
    const item = this.inbox.post(
      blankItem({
        kind: checked.deliverAt > now ? 'reminder' : 'message',
        title: checked.title,
        body: checked.body,
        tone: checked.tone,
        source: source || basename(caller.projectPath),
        projectPath: caller.projectPath,
        origin,
        actions: checked.actions,
        deliverAt: checked.deliverAt || now,
        key: checked.key,
        quiet: checked.quiet,
      }),
    )

    // Отчёт прогона заменяет только показанное сейчас: напоминание на завтра о сегодняшней
    // работе не говорит.
    if (item.arrivedAt > 0) this.noted(origin)

    return {
      id: item.id,
      deliverAt: new Date(item.deliverAt).toISOString(),
      note:
        item.arrivedAt > 0
          ? 'Shown to the person now.'
          : 'Scheduled: the person sees it at deliverAt (or as soon as the IDE is open after that).',
    }
  }

  /** Отменить по id или по ключу (ADR 0243): ключ знает модель, id - только из ответа notify. */
  cancel(caller: AgentCaller, wanted: { id: string; key: string }): { cancelled: boolean } {
    const item = this.inbox
      .all()
      .find(
        (one) =>
          one.projectPath === caller.projectPath &&
          (wanted.id ? one.id === wanted.id : one.key !== '' && one.key === wanted.key),
      )
    const named = wanted.id || `with key ${wanted.key}`

    if (!item || (item.kind !== 'message' && item.kind !== 'reminder')) {
      throw new NoticeError(`No notification ${named} of this project`)
    }

    if (item.doneAt !== 0) return { cancelled: false }

    this.inbox.close(item.id, 'cancelled')

    return { cancelled: true }
  }

  /**
   * Уведомление по ссылке или id - любого вида и состояния, каким оно стоит сейчас: ссылка
   * переживает замену по ключу (`keyedPost` держит id). Только чтение: прочитанным не отмечает.
   * Ничьё (календарь, напоминание человека самому себе) видно отовсюду, как календарь IDE.
   */
  get(caller: AgentCaller, reference: string) {
    const id = noticeIdOf(reference)
    const item = this.inbox.all().find((one) => one.id === id)

    if (!item) {
      throw new NoticeError(
        `No notification ${id}: it is gone. Closed ones are kept for a month, ${DONE_KEPT} at most, and the person can clear them sooner. The text that came with the link in the chat is all that is left.`,
      )
    }

    const { projectPath } = item

    if (!this.sees(caller, projectPath)) {
      throw new NoticeError(
        `This notification belongs to ${projectPath}, and that project is closed to this conversation: the person turned Agentic Workstation or its notifications off there.`,
      )
    }

    return noticeView(item, this.projectOf(item))
  }

  /** Оценки человека (ADR 0308) - всех проектов, которые разговору видны: мешает не один проект. */
  ratings(caller: AgentCaller, query: RatingQuery) {
    return ratingsView(this.ratingsSeen(caller), (item) => this.projectOf(item), query)
  }

  /** Отметить оценки разобранными: следующая просьба настроить уведомления начнёт с новых. */
  settleRatings(caller: AgentCaller, ids: readonly string[], how: string): { handled: number } {
    const seen = new Set(this.ratingsSeen(caller).map((entry) => entry.id))
    const unknown = ids.filter((id) => !seen.has(id))

    if (unknown.length > 0) {
      throw new NoticeError(`No rating ${unknown.join(', ')}: take the ids from list_ratings.`)
    }

    return { handled: this.ratingBook.settle(ids, how, Date.now()) }
  }

  private get ratingBook(): RatingBook {
    if (!this.inbox.ratings) throw new NoticeError(STARTING)

    return this.inbox.ratings
  }

  private ratingsSeen(caller: AgentCaller) {
    return this.ratingBook.all().filter(({ item }) => this.sees(caller, item.projectPath))
  }

  /** Своё, ничьё и того проекта, что разговору не закрыт. */
  private sees(caller: AgentCaller, projectPath: string): boolean {
    return !projectPath || projectPath === caller.projectPath || this.projects.isSeen(projectPath)
  }

  private projectOf({ projectPath }: InboxItem): NoticeProject | null {
    return projectPath ? { name: this.projects.nameOf(projectPath), path: projectPath } : null
  }

  list(caller: AgentCaller): AgentListed[] {
    return this.inbox
      .all()
      .filter(
        (item) =>
          item.projectPath === caller.projectPath &&
          (item.kind === 'message' || item.kind === 'reminder'),
      )
      .slice(0, 50)
      .map((item) => ({
        id: item.id,
        link: noticeLink(item.id),
        ...(item.key && { key: item.key }),
        title: item.title,
        state: inboxStateOf(item),
        deliverAt: new Date(item.deliverAt).toISOString(),
        outcome: item.outcome,
        ...(item.rating && { rated: RATING_WORDS[item.rating] }),
      }))
  }
}

/**
 * Связь коннектора с уведомлениями: коннекторы поднимаются раньше уведомлений, поэтому агент
 * встаёт сюда позже. Нет агента - инструмент говорит модели подождать.
 */
export class InboxLink {
  agent: InboxAgent | null = null

  get ready(): InboxAgent {
    if (!this.agent) throw new NoticeError(STARTING)

    return this.agent
  }
}
