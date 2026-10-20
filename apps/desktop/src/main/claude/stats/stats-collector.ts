import { stat } from 'node:fs/promises'
import { basename } from 'node:path'

import type { Conversation, RequestResponse } from '@shared/claude'
import type { MessageDraft } from '@shared/claude-draft'

import { callForRateLimit } from '../calls/call-reasons'
import type { CliMessage } from '../cli/cli-messages'
import { recordField, stringField } from '../cli/cli-messages'
import type { HeldRequest } from '../conversation/pending-requests'
import { findTranscript } from '../history/transcript-paths'
import { ConversationTally } from './conversation-tally'
import type { DayRecord } from './day-record'
import { projectKeyOf } from './edit-lines'
import { promptFigures } from './prompt-stats'
import { dayOf } from './stats-book'
import { localDay, hourOfDay, minuteOfDay } from './stats-dates'
import type { StatsLedger } from './stats-ledger'
import {
  HOUR_MS,
  MINUTE_MS,
  EDIT_TOOLS,
  LATE_HOURS,
  EARLY_HOURS,
  THANKS_WAYS,
  WATCH_GAP_MS,
  STATS_TICK_MS,
  HISTORIAN_AGE_MS,
  STRETCH_BRIDGE_MINUTES,
} from './stats.constants'
import type { DayWrite } from './stream-stats'
import {
  noteInit,
  turnEndOf,
  isSubagent,
  writeTurnEnd,
  noteAssistant,
  noteToolResults,
} from './stream-stats'

/** Разговор, как его видит сборщик: id, проект, глубина форка и группа. */
type Seen = Pick<Conversation, 'id' | 'projectPath' | 'sessionId' | 'groupId' | 'depth' | 'status'>

export type CollectorHost = {
  ledger: StatsLedger
  /** Живые разговоры (открытые вкладки): тикер метит минуты тех, где идёт ход. */
  conversations: () => readonly Seen[]
  now?: () => number
}

/**
 * Сборщик статистики: ему рассказывают о разговорах (поток CLI, сообщения человека,
 * решения по вопросам, вкладки), и он пишет это в сегодняшний день проекта в книге. Время
 * в панели метится по минутам из трёх источников сразу - идущий ход (тикер), действие
 * человека, рука на клавиатуре в панели, - и ни один не посчитает минуту дважды.
 */
export class StatsCollector {
  private readonly tallies = new Map<string, ConversationTally>()
  /** День, в который разговор уже посчитан: разговор - раз в день, сколько бы в нём ни шло. */
  private readonly counted = new Map<string, string>()
  private readonly forksByGroup = new Map<string, number>()
  private turnEnds: number[] = []
  /** Смотрящие по проекту и когда проект остался без них: сборщик один на все проекты. */
  private readonly watchers = new Map<string, number>()
  private readonly watchersLeftAt = new Map<string, number>()
  private readonly ticker: NodeJS.Timeout
  private readonly now: () => number

  constructor(private readonly host: CollectorHost) {
    this.now = host.now ?? Date.now
    this.ticker = setInterval(() => this.tick(), STATS_TICK_MS)
    this.ticker.unref()
  }

  dispose(): void {
    clearInterval(this.ticker)
  }

  /** Живая строка потока CLI (из транскрипта сюда ничего не идёт: прошлое уже посчитано). */
  message(conversation: Seen, message: CliMessage, accountId: string): void {
    if (message.type === 'stream_event') return

    const tally = this.tallyOf(conversation.id)
    const write = this.writer(conversation)

    if (message.type === 'assistant') noteAssistant(tally, message, write)
    if (message.type === 'user') noteToolResults(tally, message, write)

    if (message.type === 'system' && message.subtype === 'init' && !isSubagent(message)) {
      noteInit(tally, message, write)
    }

    if (message.type === 'result' && !isSubagent(message))
      this.turnEnded(conversation, tally, message)
    if (message.type === 'rate_limit_event') this.rateLimit(conversation, message, accountId)
  }

  /** Сообщение человека ушло в разговор: начат ход. remote - с привязанного телефона. */
  prompt(conversation: Seen, text: string, images: number, draft?: MessageDraft, remote = false) {
    const figures = promptFigures(text, images, draft)
    const hour = hourOfDay(this.now())

    this.writer(conversation)((day) => {
      day.prompts += 1
      day.attachments += figures.attachments
      day.quotes += figures.quotes

      if (remote) day.phonePrompts += 1
      if (EARLY_HOURS.includes(hour)) day.earlyPrompts += 1
      if (LATE_HOURS.includes(hour)) day.latePrompts += 1
      if (figures.slash) day.slash.add(figures.slash)

      day.minutes.mark(minuteOfDay(this.now()))
    })
    this.markConversation(conversation, true)
  }

  /** Человек ответил на вопрос CLI: разрешение (или отказ) и план считаются. */
  decided(
    conversation: Seen,
    held: readonly HeldRequest[],
    requestId: string,
    response: RequestResponse,
  ): void {
    const { pending } = held.find((item) => item.pending.requestId === requestId) ?? {}

    if (pending?.kind === 'permission' && response.kind === 'permission') {
      this.permission(conversation, pending.toolName, response.decision.behavior !== 'deny')
    }

    if (response.kind === 'plan') this.plan(conversation, response.approved)
  }

  /** Стоп хода с висящими вопросами разрешения - каждый из них отказ. */
  stopped(conversation: Seen, held: readonly HeldRequest[]): void {
    for (const { pending } of held) {
      if (pending.kind === 'permission') this.permission(conversation, pending.toolName, false)
    }
  }

  /** Ответ на вопрос разрешения: отказ правке - правка, развёрнутая на пороге. */
  private permission(conversation: Seen, toolName: string, allowed: boolean): void {
    this.writer(conversation)((day) => {
      day.permissionsAsked += 1

      if (allowed) day.permissionsAllowed += 1
      else day.permissionsDenied += 1

      if (!allowed && EDIT_TOOLS.has(toolName)) day.editsRefused += 1

      day.minutes.mark(minuteOfDay(this.now()))
    })
  }

  private plan(conversation: Seen, approved: boolean): void {
    this.writer(conversation)((day) => {
      if (approved) day.plansApproved += 1

      day.minutes.mark(minuteOfDay(this.now()))
    })
  }

  /**
   * Вкладка открылась. Это ещё не разговор: пустая вкладка, открытая и закрытая без слова, -
   * не разговор, его считает первый признак жизни. Форк же - дело, сделанное сразу.
   */
  async opened(conversation: Seen, isFork: boolean, resumed = false): Promise<void> {
    const inTree = isFork ? (this.forksByGroup.get(conversation.groupId) ?? 0) + 1 : 0

    if (isFork) this.forksByGroup.set(conversation.groupId, inTree)

    this.writer(conversation)((day) => {
      if (isFork) {
        day.forks += 1
        day.maxForksInTree = Math.max(day.maxForksInTree, inTree)
        day.maxDepth = Math.max(day.maxDepth, conversation.depth)
      }

      day.minutes.mark(minuteOfDay(this.now()))
    })

    if (resumed) await this.resumed(conversation)
  }

  /**
   * Прошлый разговор открыт из истории; месяц без касания - находка историка. Открыть - не
   * начать: разговор считается на общих правах, раз в день.
   */
  private async resumed(conversation: Seen) {
    const transcript = await findTranscript(conversation.projectPath, conversation.sessionId)
    const info = transcript ? await stat(transcript).catch(() => null) : null

    this.countSession(conversation)

    if (info && this.now() - info.mtimeMs >= HISTORIAN_AGE_MS) {
      this.writer(conversation)((day) => (day.historian += 1))
    }
  }

  /**
   * Рука на клавиатуре или колесе в панели: минута человека - где бы он ни был в панели,
   * минута разговора - только уже живого (пустая вкладка от этого разговором не станет).
   */
  activity(projectPath: string, conversationId: string | null): void {
    this.markMinute(projectPath)

    const conversation = this.host.conversations().find((item) => item.id === conversationId)

    if (conversation) this.markConversation(conversation, false)
  }

  /** Телефон привязан к IDE - про машину, а не про проект. */
  paired(): void {
    this.host.ledger.update((book) => (book.devicesPaired += 1))
  }

  /** Действие с привязанного телефона: ответ, разрешение, стоп. */
  phoneAction(projectPath: string): void {
    this.projectWriter(projectPath)((day) => (day.phoneActions += 1))
  }

  /**
   * Сколько людей смотрит проект. Считается выход из нуля, но не переподключение того же
   * визита: телефон в кармане рвёт связь весь день, и каждый его возврат не новый зритель.
   */
  watching(projectPath: string, count: number): void {
    const before = this.watchers.get(projectPath) ?? 0
    const leftAt = this.watchersLeftAt.get(projectPath) ?? 0

    this.watchers.set(projectPath, count)

    if (before > 0 && count === 0) return void this.watchersLeftAt.set(projectPath, this.now())
    if (before > 0 || count === 0) return
    if (leftAt !== 0 && this.now() - leftAt < WATCH_GAP_MS) return

    this.projectWriter(projectPath)((day) => (day.watched += 1))
  }

  /** Сказали спасибо: какой способ (звезда, отзыв, рассказать другу). */
  thanks(projectPath: string, way: string): void {
    if (THANKS_WAYS.has(way)) this.projectWriter(projectPath)((day) => day.thanksWays.add(way))
  }

  private turnEnded(conversation: Seen, tally: ConversationTally, result: CliMessage) {
    const turn = turnEndOf(tally, result)

    if (!turn) return

    const now = this.now()

    this.turnEnds = [...this.turnEnds.filter((at) => now - at <= HOUR_MS), now]

    const withinHour = this.turnEnds.length

    this.writer(conversation)((day) => {
      writeTurnEnd(day, turn, withinHour)
      day.minutes.mark(minuteOfDay(now))
    })
    this.markConversation(conversation, true)
  }

  /**
   * Пятичасовое окно кончилось по-настоящему (не предупреждение и не доплата). CLI повторяет
   * событие каждым ходом, пока окно стоит, - окно считается раз, по аккаунту и сбросу.
   * Недельное не считается: «Ceiling» - про окно, которое кончается по нескольку раз на дню.
   */
  private rateLimit(conversation: Seen, message: CliMessage, accountId: string) {
    const call = callForRateLimit(message, this.now())
    const info = recordField(message, 'rate_limit_info')
    const window = stringField(info, 'rateLimitType')

    if (call?.reason !== 'limit' || window.startsWith('seven_day')) return

    const mark = `${accountId}:${call.key}`

    this.writer(conversation)((day) => day.ranOutWindows.add(mark))
  }

  /** Минуты идущих ходов; вычисления закрытых вкладок - прочь: память не копится неделями. */
  private tick() {
    const live = this.host.conversations()
    const ids = new Set(live.map((conversation) => conversation.id))

    for (const conversation of live) {
      if (conversation.status !== 'running') continue

      this.markMinute(conversation.projectPath)
      this.markConversation(conversation, true)
    }

    for (const id of this.tallies.keys()) if (!ids.has(id)) this.tallies.delete(id)

    const today = localDay(this.now())

    for (const [id, day] of this.counted) if (day !== today) this.counted.delete(id)
  }

  private tallyOf(id: string): ConversationTally {
    const tally = this.tallies.get(id) ?? new ConversationTally()

    this.tallies.set(id, tally)

    return tally
  }

  /** Разговор начался сегодня - если сегодня его ещё не считали. */
  private countSession(conversation: Seen) {
    const today = localDay(this.now())

    if (this.counted.get(conversation.id) === today) return

    this.counted.set(conversation.id, today)
    this.writer(conversation)((day) => (day.sessions += 1))
  }

  private markMinute(projectPath: string) {
    this.projectWriter(projectPath)((day) => day.minutes.mark(minuteOfDay(this.now())))
  }

  /**
   * Эта минута - и разговора: его итог и самый длинный отрезок уходят в отметки дня. born -
   * событие разговора (сообщение, ход) рождает его; клавиатура лишь продлевает живой.
   */
  private markConversation(conversation: Seen, born: boolean) {
    const tally = born ? this.tallyOf(conversation.id) : this.tallies.get(conversation.id)

    if (!tally) return

    this.countSession(conversation)
    tally.mark(Math.floor(this.now() / MINUTE_MS), STRETCH_BRIDGE_MINUTES)
    this.writer(conversation)((day) => {
      day.longestSession = Math.max(day.longestSession, tally.totalMinutes)
      day.longestStretch = Math.max(day.longestStretch, tally.longestStretch)
    })
  }

  private writer(conversation: Pick<Seen, 'projectPath'>): DayWrite {
    return this.projectWriter(conversation.projectPath)
  }

  private projectWriter(projectPath: string): DayWrite {
    return (change: (day: DayRecord) => void) =>
      this.host.ledger.update((book) => {
        const day = dayOf(
          book,
          projectKeyOf(projectPath),
          basename(projectPath),
          localDay(this.now()),
        )

        change(day)
        day.updatedAt = this.now()
      })
  }
}
