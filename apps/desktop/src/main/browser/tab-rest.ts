import type { HeldTab, BrowserSessions } from './browser-sessions'

/** Что делать, когда работа встала: rest - снять курсор и рамку, close - ещё и закрыть вкладки хода. */
type Settling = 'rest' | 'close'

/**
 * Курсор и рамка агента в странице и плашка отладчика Chrome - только пока агент работает
 * (ADR 0040). Вкладка отдыхает - отладчик и рамка уходят, а вкладка остаётся в сессии, и
 * следующий вызов подключит её снова, - когда работа разговора встала (конец хода, процесс
 * кончился) или агент не трогал её дольше срока простоя. Иначе курсор стоял бы на странице
 * человека, пока открыта вкладка разговора.
 *
 * Пока идёт вызов сессии (фоновый агент работает и после конца хода), её вкладки не трогаются:
 * отдых ждёт конца вызовов. А вызов ждёт конца отдыха, который уже начался: рамку, снятую
 * посреди его подключения, никто бы не вернул.
 *
 * С концом хода вкладки, которые агент открыл и не оставил человеку, ещё и закрываются (ADR 0273) -
 * тем же порядком: ни под идущим вызовом, ни вперемешку с вызовом следующего хода.
 */
export class TabRest {
  private readonly running = new Map<string, number>()
  /** Сессии, чья работа встала, пока шёл вызов: отдых - после последнего вызова. */
  private readonly deferred = new Map<string, Settling>()
  private readonly resting = new Map<string, Promise<void>>()

  constructor(
    private readonly sessions: BrowserSessions,
    private readonly letGo: (tab: HeldTab) => Promise<void>,
    /** Закрыть вкладки кончившегося хода (BrowserSessions.endTurn). */
    private readonly closeTurn: (sessionId: string) => Promise<void>,
  ) {}

  /** Вызов инструмента сессии: работа идёт, пока он не кончится. */
  async during<T>(sessionId: string, work: () => Promise<T>): Promise<T> {
    // Новый вызов - работа снова идёт: отложенный отдых уже не к месту.
    this.deferred.delete(sessionId)
    this.running.set(sessionId, (this.running.get(sessionId) ?? 0) + 1)

    try {
      await this.resting.get(sessionId)

      return await work()
    } finally {
      const left = (this.running.get(sessionId) ?? 1) - 1

      if (left > 0) this.running.set(sessionId, left)
      else this.running.delete(sessionId)

      const settling = this.deferred.get(sessionId)

      if (left <= 0 && settling) {
        this.deferred.delete(sessionId)
        this.rest(sessionId, () => true, settling)
      }
    }
  }

  /** Работа разговора встала: его вкладки отдыхают сейчас или после идущих вызовов. */
  idle(sessionId: string, settling: Settling = 'rest'): void {
    if (!this.running.has(sessionId)) this.rest(sessionId, () => true, settling)
    // Ход кончился, а за ним и процесс: закрыть вкладки всё равно надо.
    else if (this.deferred.get(sessionId) !== 'close') this.deferred.set(sessionId, settling)
  }

  /** Вкладки, которых агент не трогал дольше idleMs, отдыхают; у сессии с вызовом - нет. */
  sweep(now: number, idleMs: number): void {
    for (const session of this.sessions.all()) {
      if (!this.running.has(session.id)) {
        this.rest(session.id, (tab) => now - tab.lastUsed > idleMs)
      }
    }
  }

  /**
   * Отпустить вкладки сессии, у которых есть что снимать. Профиль не на связи - его вкладки
   * ждут: рамка в странице жива, а снять её сейчас нечем; снимет срок простоя, когда профиль
   * вернётся.
   */
  private rest(
    sessionId: string,
    due: (tab: HeldTab) => boolean,
    settling: Settling = 'rest',
  ): void {
    const session = this.sessions.get(sessionId)
    const closes = settling === 'close' && Boolean(session?.tabs.size)
    const tabs = [...(session?.tabs.values() ?? [])].filter(
      (tab) => !tab.offline && (tab.attached || tab.framed) && due(tab),
    )

    if (!tabs.length && !closes) return

    const before = this.resting.get(sessionId) ?? Promise.resolve()
    const resting: Promise<void> = before
      .then(async () => {
        if (closes) await this.closeTurn(sessionId)

        // Закрытую вкладку отпускать незачем.
        for (const tab of tabs) if (session?.tabs.has(tab.key)) await this.letGo(tab)
      })
      .catch((error: unknown) => console.warn('[browser] вкладка не отпущена', error))
      .finally(() => {
        if (this.resting.get(sessionId) === resting) this.resting.delete(sessionId)
      })

    this.resting.set(sessionId, resting)
  }
}
