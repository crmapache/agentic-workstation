/** Потолок журнала одного разговора: записей и знаков. */
export const MAX_ENTRIES = 2000

export const MAX_CHARS = 8 * 1024 * 1024

/**
 * Нить возле разговора: шаги субагента и прогресс фоновой задачи. report - отчёт,
 * заменяющий прежние своей задачи; detail - шаг, который на телефоне прореживается.
 */
export type Strand = { key: string; kind: 'report' | 'detail' }

export type JournalEntry = { seq: number; at: number; json: string; strand: Strand | null }

/** Сколько отдать: своих записей и знаков, и как прореживать нити. */
export type TailBudget = {
  maxEntries: number
  maxChars: number
  thinning: { perStrand: number; maxEntries: number; maxChars: number } | null
}

export const WHOLE: TailBudget = { maxEntries: Infinity, maxChars: Infinity, thinning: null }

/**
 * Телефону - конец разговора, а не весь журнал: очередь наружу ограничена, и
 * переполненная выбрасывается целиком (как CatchUp.tailOf в ACC).
 */
export const PHONE_TAIL: TailBudget = {
  maxEntries: 300,
  maxChars: 1024 * 1024,
  thinning: { perStrand: 30, maxEntries: 150, maxChars: 512 * 1024 },
}

/**
 * Журнал разговора с номерами (как SessionJournal в ACC): каждое сообщение для экрана
 * получает номер и время, и подключившийся догоняет с номера, который у него есть.
 * «Хвост обрезан» говорится явно, а не выводится из дыр в номерах.
 */
export class Journal {
  private entries: JournalEntry[] = []
  private nextSeq: number
  private goneThrough: number
  private wipedThrough: number
  private chars = 0

  constructor(
    after = 0,
    private readonly maxEntries = MAX_ENTRIES,
    private readonly maxChars = MAX_CHARS,
  ) {
    this.nextSeq = after + 1
    this.goneThrough = after
    this.wipedThrough = after
  }

  append(json: string, at: number, strand: Strand | null = null): JournalEntry {
    const entry: JournalEntry = { seq: this.nextSeq, at, json, strand }

    this.nextSeq += 1

    // Отчёт флота заменяет все прежние своей задачи: иначе часы работы забили бы журнал копиями.
    if (strand?.kind === 'report') {
      this.entries = this.entries.filter((kept) => {
        const superseded = kept.strand?.key === strand.key

        if (superseded) this.chars -= kept.json.length

        return !superseded
      })
    }

    this.entries.push(entry)
    this.chars += json.length
    this.trim()

    return entry
  }

  /** Записи после seq в рамках бюджета и обрезано ли начало. */
  tail(seq: number, budget: TailBudget = WHOLE): { entries: JournalEntry[]; truncated: boolean } {
    const after = this.entries.filter((entry) => entry.seq > seq)
    const missing = this.entries.length > 0 && seq < this.goneThrough
    const { thinning } = budget
    const size = after.reduce((sum, entry) => sum + entry.json.length, 0)

    if (!thinning && after.length <= budget.maxEntries && size <= budget.maxChars) {
      return { entries: after, truncated: missing }
    }

    const kept: JournalEntry[] = []
    const perStrand = new Map<string, number>()
    let own = { entries: 0, chars: 0 }
    let strands = { entries: 0, chars: 0 }
    let cutAt = -1

    for (let index = after.length - 1; index >= 0; index -= 1) {
      const entry = after[index]

      if (!entry) continue

      const length = entry.json.length

      if (thinning && entry.strand?.kind === 'detail') {
        const taken = perStrand.get(entry.strand.key) ?? 0
        const fits =
          taken < thinning.perStrand &&
          strands.entries < thinning.maxEntries &&
          strands.chars + length <= thinning.maxChars

        if (fits) {
          perStrand.set(entry.strand.key, taken + 1)
          strands = { entries: strands.entries + 1, chars: strands.chars + length }
          kept.unshift(entry)
        }

        continue
      }

      if (
        own.entries > 0 &&
        (own.entries >= budget.maxEntries || own.chars + length > budget.maxChars)
      ) {
        cutAt = index
        break
      }

      own = { entries: own.entries + 1, chars: own.chars + length }
      kept.unshift(entry)
    }

    const ownCut =
      cutAt >= 0 && after.slice(0, cutAt + 1).some((entry) => entry.strand?.kind !== 'detail')

    return { entries: kept, truncated: missing || ownCut }
  }

  lastSeq(): number {
    return this.nextSeq - 1
  }

  isEmpty(): boolean {
    return this.entries.length === 0
  }

  /** Сброс (`/clear`, другой разговор во вкладке): нумерация идёт дальше. */
  reset(): void {
    this.goneThrough = this.nextSeq - 1
    this.wipedThrough = this.nextSeq - 1
    this.entries = []
    this.chars = 0
  }

  /** Клиент с номером до сброса держит ленту, которой больше нет: ему - как ничего не видевшему. */
  wiped(seq: number): boolean {
    return seq >= 1 && seq <= this.wipedThrough
  }

  /**
   * Откат: убрать запись, где впервые встречается marker, и всё после неё; вернуть номер,
   * с которого начался убранный кусок. Не нашлась - сообщение старше журнала, и CLI
   * отрезал там: уходит всё. Нумерация идёт дальше - запись «обрезано» встанет следом.
   */
  cutFrom(marker: string): number {
    const found = this.entries.findIndex((entry) => entry.json.includes(marker))
    const at = Math.max(found, 0)
    const from = this.entries[at]?.seq ?? this.nextSeq

    for (const removed of this.entries.splice(at)) this.chars -= removed.json.length

    return from
  }

  private trim() {
    while (
      this.entries.length > this.maxEntries ||
      (this.chars > this.maxChars && this.entries.length > 1)
    ) {
      const removed = this.entries.shift()

      if (!removed) break

      this.chars -= removed.json.length
      this.goneThrough = Math.max(this.goneThrough, removed.seq)
    }
  }
}

/** Нить строки CLI: прогресс задачи (отчёт флота или шаг) или шаг субагента. */
export const strandOf = (event: Record<string, unknown>): Strand | null => {
  if (event['type'] === 'system' && event['subtype'] === 'task_progress') {
    const taskId = event['task_id']

    if (typeof taskId !== 'string') return null

    const progress = event['workflow_progress']
    const isReport = Array.isArray(progress) && progress.length > 0

    return { key: `task:${taskId}`, kind: isReport ? 'report' : 'detail' }
  }

  const parent = event['parent_tool_use_id']

  return typeof parent === 'string' && parent ? { key: `agent:${parent}`, kind: 'detail' } : null
}

/** Номер и время - в начало сообщения, как SessionMessages.stamp: так их читает телефон. */
export const stamp = (json: string, seq: number, at: number): string =>
  json.length > 2 ? `{"seq":${seq},"at":${at},${json.slice(1)}` : `{"seq":${seq},"at":${at}}`
