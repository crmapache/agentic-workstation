import type { CalendarSource, CalendarFailure } from '@shared/calendar'
import { isAiSourceKind } from '@shared/calendar'
import { MINUTE_MS, SECOND_MS } from '@shared/time-units'

import type { CalendarService } from './calendar-service'
import type { SourceResult } from './calendar-snapshot'
import type { SyncWindow } from './calendar-window'
import { directWindow } from './calendar-window'
import type { AiRead, AiReadPlan } from './ai/calendar-ai-run'

/** Прямые источники обновляются сами так часто: звонок, поставленный утром, виден к обеду. */
const DIRECT_EVERY_MS = 15 * MINUTE_MS

/** Открытие вида перечитывает прямой источник, прочитанный раньше этого. */
const STALE_ON_VIEW_MS = 5 * MINUTE_MS

/** После сна сеть поднимается не сразу: синк - с паузой. */
const AFTER_WAKE_MS = 30 * SECOND_MS

export type AiSource = Extract<CalendarSource, { kind: 'ai-browser' | 'ai-screen' }>

/** Кто читает источники: прямые - сама IDE, остальные - ИИ (calendar-ai-run.ts). */
export type SourceReaders = {
  direct: (source: CalendarSource, window: SyncWindow, signal: AbortSignal) => Promise<SourceResult>
  ai: (source: AiSource, plan: AiReadPlan, signal: AbortSignal) => Promise<AiRead>
}

/** Кнопка человека: всё сразу, экран тоже - он сам нажал. */
const BY_PERSON: AiReadPlan = { browser: true, screen: 'now' }
/** Просьба ИИ из разговора: браузер; экран забрал бы мышь у человека за работой. */
const BY_AI: AiReadPlan = { browser: true, screen: 'never' }
/** Утро без человека: браузер сразу, экран - когда человек отойдёт (ADR 0177). */
const UNATTENDED: AiReadPlan = { browser: true, screen: 'away' }
/** Человек отошёл: только экран, браузер уже сказал своё. */
const SCREEN_AWAY: AiReadPlan = { browser: false, screen: 'away' }

/** Какой план у источника утром: у экранного браузера нет. */
const unattendedOf = (source: AiSource): AiReadPlan =>
  source.kind === 'ai-screen' ? SCREEN_AWAY : UNATTENDED

const isAi = (source: CalendarSource): source is AiSource => isAiSourceKind(source.kind)

/** Читатель упал там, где не ждали: источник встаёт с причиной, а не висит «идёт». */
const unexpected =
  (failure: CalendarFailure) =>
  (error: unknown): SourceResult => {
    console.warn('[calendar] источник не прочитался', error)

    return { ok: false, failure }
  }

/**
 * Движок синка календаря (ADR 0114, 0177). Прямые источники читаются параллельно и сами: по
 * таймеру, при открытии вида и после сна. ИИ-источники - по просьбе (кнопка, инструмент) и утром,
 * строго по одному: Chrome человека и его мышь общие на все. Источник, который уже читается,
 * второй раз не встаёт. Экран без человека ждёт, пока он отойдёт: источник встаёт в «away», а
 * часы календаря зовут retryAway, когда компьютер свободен.
 */
export class CalendarSync {
  private readonly running = new Map<string, AbortController>()
  private readonly aiQueue: { id: string; plan: AiReadPlan }[] = []
  /** Источники, поставленные без человека (утро, ожидание): их сбой - карточкой. */
  private readonly unattended = new Set<string>()
  /** Источники, чей экран ждёт, пока человек отойдёт. */
  private readonly away = new Set<string>()
  private aiBusy = false
  /** Синк без человека не прочитал источник. */
  onUnattendedFailure: (source: CalendarSource, failure: CalendarFailure) => void = () => undefined
  private timer: ReturnType<typeof setInterval> | null = null
  private wake: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly service: CalendarService,
    private readonly readers: SourceReaders,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Таймер прямых источников и первое чтение тех, что давно не читались. */
  start(): void {
    this.timer = setInterval(() => this.syncDirect(0), DIRECT_EVERY_MS)
    this.timer.unref()
    this.syncDirect(STALE_ON_VIEW_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    if (this.wake) clearTimeout(this.wake)

    this.cancel(null)
  }

  /** Синк источника или всех; withAi - и тех, что читает ИИ. */
  sync(sourceId: string | null, withAi: boolean): void {
    for (const source of this.service.readable) {
      if (sourceId !== null && source.id !== sourceId) continue
      if (isAi(source)) {
        if (withAi || sourceId !== null) this.enqueueAi(source, BY_PERSON)
      } else {
        void this.runDirect(source)
      }
    }
  }

  /**
   * Синк по просьбе ИИ из разговора: прямые источники, с withAi - и браузерные; по экрану -
   * никогда, ни источник, ни запасной путь: он забирает мышь человека. Ответ - сколько встало.
   */
  syncFromAi(withAi: boolean): number {
    let started = 0

    for (const source of this.service.readable) {
      if (!isAi(source)) {
        void this.runDirect(source)
        started += 1
      } else if (withAi && source.kind === 'ai-browser') {
        this.enqueueAi(source, BY_AI)
        started += 1
      }
    }

    return started
  }

  /**
   * Утренний синк (ADR 0116, 0177): ИИ-источники, которые сегодня ещё не читались. Браузер -
   * сразу, экран (источник по экрану и запасной путь) - только когда человек отошёл.
   */
  syncMorning(sources: readonly CalendarSource[]): void {
    for (const source of sources) {
      if (isAi(source)) this.enqueueAi(source, unattendedOf(source), true)
    }
  }

  /** Источники, чей экран ждёт человека, который отойдёт. */
  awaiting(): string[] {
    return [...this.away]
  }

  /** Человек отошёл и компьютер свободен: экраны, которые ждали, - в очередь. */
  retryAway(): void {
    for (const id of this.away) {
      const source = this.service.source(id)

      if (!source || !isAi(source)) {
        this.away.delete(id)
        continue
      }

      this.enqueueAi(source, SCREEN_AWAY, true)
    }
  }

  /** Ждать человека для этих экранов: так часы возвращают ожидание после перезапуска IDE. */
  awaitAway(ids: readonly string[]): void {
    for (const id of ids) {
      if (this.running.has(id) || this.aiQueue.some((item) => item.id === id)) continue

      this.away.add(id)
      this.service.setPhase(id, 'away')
    }
  }

  /** Рабочий день кончился: экраны больше не ждут, о них помнит карточка с кнопкой Sync. */
  dropAway(): void {
    for (const id of this.away) {
      if (!this.running.has(id)) this.service.setPhase(id, null)
    }

    this.away.clear()
  }

  /** Остановить синк источника или всех: очередь ИИ пустеет, идущие гаснут, ожидание тоже. */
  cancel(sourceId: string | null): void {
    for (let index = this.aiQueue.length - 1; index >= 0; index -= 1) {
      const id = this.aiQueue[index]?.id

      if (id !== undefined && (sourceId === null || id === sourceId)) {
        this.aiQueue.splice(index, 1)
        this.unattended.delete(id)
        this.service.setPhase(id, null)
      }
    }

    for (const id of [...this.away]) {
      if (sourceId !== null && id !== sourceId) continue

      this.away.delete(id)
      if (!this.running.has(id)) this.service.setPhase(id, null)
    }

    for (const [id, controller] of this.running) {
      if (sourceId === null || id === sourceId) controller.abort()
    }
  }

  /** Вид открыли: прямые источники, прочитанные давно, - заново. */
  viewed(): void {
    this.syncDirect(STALE_ON_VIEW_MS)
  }

  /** Компьютер проснулся: прямые источники - после паузы на сеть. */
  resumed(): void {
    if (this.wake) clearTimeout(this.wake)

    this.wake = setTimeout(() => this.syncDirect(0), AFTER_WAKE_MS)
  }

  /**
   * Компьютер в другом поясе (ADR 0293): прямые источники - заново. Время без пояса в файле ICS живёт
   * по часам компьютера, а окно чтения - от местной полуночи.
   */
  zoneChanged(): void {
    this.syncDirect(0)
  }

  /** Прямые источники, прочитанные раньше чем staleMs назад (0 - все). */
  private syncDirect(staleMs: number): void {
    const now = this.now()

    for (const source of this.service.readable) {
      const lastOk = this.service.lastOkAt(source.id)

      if (!isAi(source) && (staleMs === 0 || lastOk === null || now - lastOk > staleMs)) {
        void this.runDirect(source)
      }
    }
  }

  private async runDirect(source: CalendarSource): Promise<void> {
    if (this.running.has(source.id)) return

    const controller = new AbortController()

    this.running.set(source.id, controller)
    this.service.setPhase(source.id, 'running')

    try {
      const result = await this.readers
        .direct(source, directWindow(this.now()), controller.signal)
        .catch(unexpected('network'))

      await this.service.applyRead(source.id, result)
    } finally {
      this.running.delete(source.id)
    }
  }

  /**
   * В очередь ИИ; источник уже в ней - план человека главнее плана без него. unattended - ставят
   * без человека: сбой такого чтения придёт карточкой. Уже идущий или стоящий источник этой
   * пометки не получает - его ставил не этот вызов.
   */
  private enqueueAi(source: AiSource, plan: AiReadPlan, unattended = false): void {
    if (this.running.has(source.id)) return

    const queued = this.aiQueue.find((item) => item.id === source.id)

    if (queued) {
      if (plan === BY_PERSON) {
        queued.plan = plan
        this.unattended.delete(source.id)
      }

      return
    }

    if (unattended) this.unattended.add(source.id)

    this.aiQueue.push({ id: source.id, plan })
    this.service.setPhase(source.id, 'queued')
    void this.pumpAi()
  }

  /** Следующий из очереди ИИ, если слот свободен. */
  private async pumpAi(): Promise<void> {
    if (this.aiBusy) return

    const item = this.aiQueue.shift()
    const source = item === undefined ? null : this.service.source(item.id)

    if (!item || !source || !isAi(source)) {
      if (this.aiQueue.length) void this.pumpAi()

      return
    }

    const controller = new AbortController()

    this.aiBusy = true
    this.running.set(source.id, controller)
    this.service.setPhase(source.id, 'running')

    try {
      const read = await this.readers
        .ai(source, item.plan, controller.signal)
        .catch((error: unknown) => ({ result: unexpected('ai-failed')(error), screenLeft: false }))

      await this.settle(source, read)
    } finally {
      this.unattended.delete(source.id)
      this.running.delete(source.id)
      this.aiBusy = false
      void this.pumpAi()
    }
  }

  /** Что прочитано - в снимок; экран на потом - в ожидание; сбой без человека - карточкой. */
  private async settle(source: AiSource, { result, screenLeft }: AiRead): Promise<void> {
    if (result) await this.service.applyRead(source.id, result)

    if (screenLeft) {
      this.away.add(source.id)
      this.service.setPhase(source.id, 'away')

      return
    }

    this.away.delete(source.id)
    if (!result) this.service.setPhase(source.id, null)

    // Остановленный человеком - не сбой: он сам знает.
    if (this.unattended.has(source.id) && result && !result.ok && result.failure !== 'cancelled') {
      this.onUnattendedFailure(source, result.failure)
    }
  }
}
