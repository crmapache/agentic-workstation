/** Вызов правки, чей результат ещё не пришёл: что он даст дню, если приземлится. */
export type PendingEdit = {
  path: string
  added: number
  removed: number
  singleLine: boolean
}

/**
 * Что статистика помнит об одном разговоре между событиями: то, что из одного события не
 * собрать. Вызовы правок ждут своих результатов (отказанная и упавшая правка не считается),
 * ход копит свои файлы, минуты разговора складываются в самый длинный непрерывный отрезок.
 */
export class ConversationTally {
  readonly pending = new Map<string, PendingEdit>()
  /** Файлы, тронутые текущим ходом (хэши). */
  turnFiles = new Set<string>()
  /** Ход трогал тест. */
  touchedTest = false
  /** Последняя настоящая модель основного разговора - ход засчитывается ей. */
  lastModel = ''
  /** Нарастающая цена сессии от CLI: цена хода - разность. */
  lastCost = 0
  /** Сессия CLI, к которой относится lastCost. */
  sessionId = ''
  /** Последний список задач был выполнен целиком: тот же список дважды - одно дело. */
  todoComplete = false
  /** Минуты жизни разговора на одной шкале через дни (минуты эпохи). */
  private readonly minutes = new Set<number>()
  private stretchStart = 0
  private stretchEnd = 0
  private longest = 0

  /** Сколько минут разговор был живым. */
  get totalMinutes(): number {
    return this.minutes.size
  }

  /** Самый длинный непрерывный отрезок, минут. */
  get longestStretch(): number {
    return this.longest
  }

  /**
   * Ещё одна минута разговора и что она делает с отрезком. Пауза не длиннее bridge минут
   * отрезок не рвёт. Минута раньше конца отрезка - часы машины ушли назад: в итог она идёт,
   * а идущий отрезок не удлиняет.
   */
  mark(minute: number, bridge: number): void {
    if (this.minutes.has(minute)) return

    this.minutes.add(minute)

    if (minute < this.stretchEnd) return
    if (this.stretchStart === 0 || minute - this.stretchEnd > bridge + 1) this.stretchStart = minute

    this.stretchEnd = minute
    this.longest = Math.max(this.longest, minute - this.stretchStart + 1)
  }

  /** Ход кончился: его файлы и тест уходят в день, ждущие вызовы - больше не придут. */
  takeTurn(): { files: number; touchedTest: boolean } {
    const turn = { files: this.turnFiles.size, touchedTest: this.touchedTest }

    this.turnFiles = new Set()
    this.touchedTest = false
    this.pending.clear()

    return turn
  }
}
