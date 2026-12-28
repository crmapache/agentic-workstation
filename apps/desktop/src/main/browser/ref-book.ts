import type { SnapshotEntry } from './ax-snapshot'
import { MAIN_FRAME } from './frame-refs'
import type { ElementRef, SnapshotFrame } from './frame-refs'

/**
 * Книга ссылок вкладки (ADR 0301): пока документ жив, у одного узла одна и та же ссылка, а номер
 * пропавшего узла или фрейма другому не достаётся. Раньше ссылки нумеровались заново на каждом
 * снимке, и `e12` из прошлого снимка молча указывала на чужой элемент. На устойчивых ссылках
 * держатся и ответ «что поменялось» (snapshot-diff.ts), и ссылка на элемент, найденный скриптом.
 */

/**
 * Счётчики номеров - одни на разговор, а не на вкладку: ссылка, которую модель помнит по другой
 * вкладке или прошлому ходу, не совпадёт ни с чьей и получит отказ, а не чужую кнопку.
 */
export type RefNumbers = { element: number; frame: number; snapshot: number }

export const newRefNumbers = (): RefNumbers => ({ element: 0, frame: 0, snapshot: 0 })

/** Снимок, который модель получила: от него считается разница. */
export type KeptSnapshot = {
  id: number
  entries: readonly SnapshotEntry[]
  truncated: boolean
  /** Шапка того ответа: изменилась - уйдёт с разницей. */
  header: SnapshotHeader
  /** Сколько знаков разницы модель получила после последнего полного текста. */
  patched: number
}

export type SnapshotHeader = { url: string; title: string; scroll: string }

/** Сколько снимков помнить: свой последний есть у разговора и у его субагентов в той же вкладке. */
const SNAPSHOTS_MAX = 8

/** Больше ссылок - забыть те, которых нет ни в одном из помнимых снимков. */
const REFS_MAX = 20_000

type Slot = { frame: SnapshotFrame; refs: Map<number, string> }

export class RefBook {
  /** Фреймы по номеру: '' - главный, f1, f2… */
  private readonly slots = new Map<string, Slot>()
  /** Документ фрейма → его номер. */
  private readonly documents = new Map<string, string>()
  private readonly elements = new Map<string, { frame: string; node: number }>()
  private snapshots: KeptSnapshot[] = []
  /** Главный документ, чьи узлы здесь; null - снимка ещё не было. */
  private main: string | null = null
  private doubted = false

  constructor(private readonly numbers: RefNumbers = newRefNumbers()) {
    this.slots.set('', { frame: MAIN_FRAME, refs: new Map() })
  }

  get size(): number {
    return this.elements.size
  }

  /**
   * Адрес вкладки сменился, а тот же ли документ - ещё неизвестно: сайт поменял адрес сам
   * (pushState) или открыл новую страницу, пока отладчик был снят. До проверки (settle) ссылки не
   * действуют: у новой страницы в другом процессе узлы с теми же номерами - чужие.
   */
  doubt(): void {
    this.doubted = this.elements.size > 0 || this.snapshots.length > 0
  }

  get isDoubted(): boolean {
    return this.doubted
  }

  /**
   * Главный документ вкладки сейчас. Другой или неизвестный (null) - прежние ссылки и снимки
   * уходят: лучше лишний снимок, чем клик по чужому узлу.
   */
  settle(document: string | null): void {
    if (document === null || document !== this.main) this.clear()

    this.main = document
    this.doubted = false
  }

  /** Документ ушёл: ссылки и снимки больше ни на что не указывают. Номера идут дальше. */
  clear(): void {
    this.slots.clear()
    this.slots.set('', { frame: MAIN_FRAME, refs: new Map() })
    this.documents.clear()
    this.elements.clear()
    this.snapshots = []
    this.main = null
    this.doubted = false
  }

  /** Номер фрейма по его документу: тот же документ - тот же номер, новый - следующий. */
  frameId(document: string): string {
    const known = this.documents.get(document)

    if (known) return known

    this.numbers.frame += 1

    const id = `f${this.numbers.frame}`

    this.documents.set(document, id)

    return id
  }

  /** Как сейчас дотянуться до фрейма: его сессия и элемент iframe могли смениться. */
  placeFrame(frame: SnapshotFrame): void {
    const slot = this.slots.get(frame.id)

    if (slot) slot.frame = frame
    else this.slots.set(frame.id, { frame, refs: new Map() })
  }

  /** Ссылка узла: прежняя, если он уже назван, иначе следующий номер. */
  refOf(frame: string, node: number): string {
    const slot = this.slots.get(frame) ?? this.slots.get('')
    const known = slot?.refs.get(node)

    if (known) return known

    this.numbers.element += 1

    const ref = `${frame}e${this.numbers.element}`

    slot?.refs.set(node, ref)
    this.elements.set(ref, { frame, node })

    return ref
  }

  /** Элемент по ссылке; такой нет или страница под сомнением - undefined. */
  element(ref: string): ElementRef | undefined {
    const found = this.doubted ? undefined : this.elements.get(ref)

    return found && { node: found.node, frame: this.slots.get(found.frame)?.frame ?? MAIN_FRAME }
  }

  snapshot(id: number): KeptSnapshot | undefined {
    return this.doubted ? undefined : this.snapshots.find((item) => item.id === id)
  }

  /** Запомнить отданный модели снимок; ответ - его номер. */
  keep(snapshot: Omit<KeptSnapshot, 'id'>): number {
    this.numbers.snapshot += 1

    const id = this.numbers.snapshot

    this.snapshots = [...this.snapshots, { ...snapshot, id }].slice(-SNAPSHOTS_MAX)
    this.prune()

    return id
  }

  /**
   * Снимков у модели больше нет: провайдер сжал историю разговора, и их текст остался в прошлом.
   * Ссылки живут - узлы на месте, - а следующий снимок будет полным.
   */
  forgetSnapshots(): void {
    this.snapshots = []
  }

  private prune(): void {
    if (this.elements.size <= REFS_MAX) return

    const shown = new Set(
      this.snapshots.flatMap(({ entries }) => entries.flatMap(({ ref }) => (ref ? [ref] : []))),
    )

    for (const [ref, { frame, node }] of this.elements) {
      if (shown.has(ref)) continue

      this.elements.delete(ref)
      this.slots.get(frame)?.refs.delete(node)
    }
  }
}
