import { homeKeyOf } from './edit-lines'
import { tokensByDay, recordTokens } from './stats-book'
import { localDay } from './stats-dates'
import type { StatsLedger } from './stats-ledger'
import { HOUR_MS, TOKENS_SLACK_MS } from './stats.constants'
import { AnswerSet, lineTokens, readLinesFrom, transcriptFiles } from './transcript-answers'

/**
 * Токены по часам из транскриптов CLI - в книгу статистики. Из транскриптов, а не из ходов
 * панели: ход отчитывается только за основной разговор, без субагентов, и мимо вкладок идут
 * целые прогоны. Счётчик «tok» у поля и график вкладки читают одну и ту же книгу - разойтись
 * не могут.
 *
 * Первое чтение - все транскрипты (гигабайты), свежие файлы первыми: счётчик у поля ждёт
 * только их. Дальше - только дописанное в файлы последних суток с запасом: последние двое
 * суток ответов держатся в памяти целиком, и их часы каждый раз полные. Книга помнит
 * историю и после того, как CLI сотрёт старые транскрипты.
 */
export class TranscriptTokens {
  /** До какого байта прочитан каждый файл. */
  private readonly offsets = new Map<string, number>()
  /** Ответы последних двух суток - часы окна собираются из них целиком. */
  private readonly recent = new AnswerSet()
  private reading: Promise<void> | null = null
  /** Свежие файлы первого чтения дочитаны: счётчику у поля больше ждать нечего. */
  private freshRead: Promise<void> | null = null

  constructor(
    private readonly ledger: StatsLedger,
    private readonly projectsDir: () => Promise<string>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Идёт чтение транскриптов: вкладка говорит «считаю», а не «ничего не потрачено». */
  get isReading(): boolean {
    return this.reading !== null
  }

  /** Сколько токенов ушло сегодня по всем проектам машины. */
  async count(): Promise<number> {
    if (this.reading) await (this.freshRead ?? this.reading)
    else await this.refresh()

    const today = localDay(this.now())

    return this.ledger.read((book) =>
      (tokensByDay(book).get(today) ?? []).reduce((a, b) => a + b, 0),
    )
  }

  /**
   * Вкладку открыли до первого чтения - начать его, не дожидаясь счётчика у поля. Ответ -
   * когда чтение уже идёт (или не нужно): вкладка сразу скажет «считаю», а не «ничего».
   */
  async readIfNever(): Promise<void> {
    if (this.reading) return

    const root = await this.projectsDir()
    const home = this.ledger.read((book) => book.tokens.get(homeKeyOf(root)))

    if (!home?.readAt && !this.reading) void this.refresh()
  }

  /** Дочитать изменённое; одно чтение за раз - второй вопрос ждёт первое. */
  refresh(): Promise<void> {
    if (this.reading) return this.reading

    let markFresh: () => void = () => undefined

    // Обещание свежих - сразу, до первого await: счётчик, спросивший следом, ждёт его.
    this.freshRead = new Promise((resolve) => (markFresh = resolve))
    this.reading = this.read(() => markFresh()).finally(() => {
      markFresh()
      this.reading = null
      this.freshRead = null
    })

    return this.reading
  }

  private async read(markFresh: () => void) {
    const root = await this.projectsDir()
    const home = homeKeyOf(root)
    const started = this.now()
    // По часу: час, разрезанный границей окна, сложился бы из двух половин дважды.
    const cutoff = Math.floor((started - TOKENS_SLACK_MS) / HOUR_MS) * HOUR_MS
    const readAt = this.ledger.read((book) => book.tokens.get(home)?.readAt ?? 0)
    const since = readAt === 0 ? 0 : Math.min(readAt - TOKENS_SLACK_MS, cutoff)
    const files = await transcriptFiles(root, since)
    const old = new AnswerSet()
    let freshDone = false

    for (const file of files) {
      if (!freshDone && file.mtimeMs < cutoff) {
        // Свежие кончились: их часы - в книгу сейчас, счётчик у поля больше не ждёт.
        freshDone = true
        this.record(home, old, 0)
        markFresh()
      }

      const known = this.offsets.get(file.path) ?? 0
      // Файл стал короче (переписан) - читается заново.
      const offset = file.size < known ? 0 : known

      if (file.size === offset) continue

      const end = await readLinesFrom(file.path, offset, (line) => {
        const answer = lineTokens(line)

        if (answer)
          (answer.at >= cutoff ? this.recent : old).add(answer.key, answer.at, answer.tokens)
      })

      this.offsets.set(file.path, end)
    }

    this.recent.forgetBefore(cutoff)
    this.record(home, old, started)
  }

  /** Часы окна и прочитанные старые - в книгу, каждый час по большему. */
  private record(home: string, old: AnswerSet, at: number) {
    const hours = old.hours()

    for (const [hour, tokens] of this.recent.hours()) {
      hours.set(hour, (hours.get(hour) ?? 0) + tokens)
    }

    const known = this.ledger.read((book) => book.tokens.get(home))
    const grew = [...hours].some(([hour, tokens]) => tokens > (known?.hours.get(hour) ?? 0))
    const firstDone = at > 0 && !known?.readAt

    // Ничего не выросло и первое чтение уже отмечено: книга та же, окно не дёргается.
    if (!grew && !firstDone) return

    this.ledger.update((book) => {
      const record = book.tokens.get(home) ?? { hours: new Map<number, number>(), readAt: 0 }

      recordTokens(record, hours, at)
      book.tokens.set(home, record)
    })
  }
}
