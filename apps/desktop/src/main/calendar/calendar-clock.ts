import type { CalendarSource } from '@shared/calendar'
import { MINUTE_MS, SECOND_MS } from '@shared/time-units'
import { workDayAt, isWorkTime, workDayStart } from '@shared/work-time'

import {
  awayCard,
  AWAY_CARD,
  staleCard,
  morningDue,
  morningPlan,
  leftForScreen,
} from './calendar-morning'
import { dueReminders, reminderCard } from './calendar-reminders'
import type { CalendarService } from './calendar-service'
import type { CalendarSync } from './calendar-sync'
import type { CalendarNotices } from './ai/calendar-sign-in'

/** Тик часов: напоминание приходит не позже полуминуты после срока. */
const TICK_MS = 30 * SECOND_MS

/**
 * Часы календаря (ADR 0116, 0177): раз в полминуты - напоминания о звонках, утренний синк и
 * экраны, которые ждут, пока человек отойдёт. Один таймер на всё: всё смотрит на время,
 * настройки и простой компьютера, а не на события синка.
 */
export class CalendarClock {
  private timer: ReturnType<typeof setInterval> | null = null
  private ticking = false
  /** Карточка «экран ждёт»: её id и источники, о которых она. */
  private waitCard: { id: string; sources: string[] } | null = null
  /** Первый шаг после старта IDE уже вернул ожидание экрана. */
  private resumed = false

  constructor(
    private readonly service: CalendarService,
    private readonly sync: CalendarSync,
    private readonly notices: CalendarNotices,
    /** Человек отошёл от компьютера: экран можно брать без него. */
    private readonly away: () => boolean,
    private readonly now: () => number = () => Date.now(),
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS)
    this.timer.unref()
    void this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  /** Один шаг часов; следующий не встаёт, пока не дописан этот (запись на диск). */
  async tick(): Promise<void> {
    if (this.ticking) return

    this.ticking = true

    try {
      const now = this.now()

      if (!this.resumed) this.resume(now)

      await this.remind(now)
      await this.morning(now)
      this.waitForAway(now)
    } finally {
      this.ticking = false
    }
  }

  private async remind(now: number): Promise<void> {
    const { reminders } = this.service.settings
    const horizon = now + (Math.max(0, ...reminders) + 1) * MINUTE_MS
    const { meetings } = this.service.meetingsIn(now - MINUTE_MS, horizon)
    const { due, reminded } = dueReminders(meetings, reminders, this.service.marks.reminded, now)
    const changed =
      JSON.stringify(Object.keys(reminded)) !==
      JSON.stringify(Object.keys(this.service.marks.reminded))

    for (const one of due)
      this.notices.post(reminderCard(one, this.service.sources, this.service.clockFormat))

    if (changed) await this.service.setMarks({ reminded })
  }

  private async morning(now: number): Promise<void> {
    const { settings } = this.service
    const today = morningDue(settings, this.service.marks.morningOn, now)

    if (!today) return

    const { read, remind } = morningPlan(
      settings,
      this.service.readable,
      (id) => this.service.lastOkAt(id),
      now,
    )

    // Новый день - новое ожидание: вчерашняя карточка о нём уже не к месту, и та, что пережила
    // перезапуск IDE, тоже.
    this.closeWaitCard('withdrawn')

    const stale = this.notices.openId(AWAY_CARD)

    if (stale) this.notices.close(stale, 'withdrawn')

    this.sync.syncMorning(read)

    if (remind.length) this.notices.post(staleCard(remind))

    await this.service.setMarks({ morningOn: today })
  }

  /**
   * Экраны, которые ждут человека (ADR 0177): отошёл - в очередь, рабочий день кончился - больше
   * не ждут. Карточка с кнопкой Sync - пока хоть один не прочитан сегодня.
   */
  private waitForAway(now: number): void {
    const waiting = this.sync.awaiting()

    if (waiting.length && !isWorkTime(this.service.settings, now)) this.sync.dropAway()
    else if (waiting.length && this.away()) this.sync.retryAway()

    const card = this.waitCard
    const { settings } = this.service
    const today = workDayStart(settings, now)

    if (card?.sources.every((id) => (this.service.lastOkAt(id) ?? 0) >= today)) {
      this.closeWaitCard('done')
    }
    if (waiting.length && !waiting.every((id) => this.waitCard?.sources.includes(id))) {
      const sources = [...new Set([...(this.waitCard?.sources ?? []), ...waiting])]
      const item = awayCard(
        sources
          .map((id) => this.service.source(id))
          .filter((source): source is CalendarSource => source !== null),
        workDayAt(settings, now),
      )

      this.closeWaitCard('withdrawn')
      this.notices.post(item)
      this.waitCard = { id: item.id, sources }
    }
  }

  /**
   * Старт IDE после утреннего синка: память часов пуста, а экраны, которым браузер сегодня не
   * помог, всё ещё ждут человека. Ожидание и своя карточка возвращаются по состоянию источников.
   */
  private resume(now: number): void {
    this.resumed = true

    const { settings, marks } = this.service
    const today = workDayAt(settings, now)

    if (settings.morningSync !== 'sync' || marks.morningOn !== today) return

    const left = this.service
      .state()
      .sources.filter((source) => !source.needsSetup && leftForScreen(settings, source, now))
      .map((source) => source.id)
    const card = this.notices.openId(`${AWAY_CARD}${today}:`)

    if (card) this.waitCard = { id: card, sources: left }
    if (isWorkTime(settings, now)) this.sync.awaitAway(left)
  }

  private closeWaitCard(outcome: string): void {
    if (this.waitCard) this.notices.close(this.waitCard.id, outcome)

    this.waitCard = null
  }
}
