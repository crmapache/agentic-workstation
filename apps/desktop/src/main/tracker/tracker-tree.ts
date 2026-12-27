import { dayGroupOf } from '@shared/tracker-days'

import { byRank } from '../cloud/sync-rank'
import type { RecordKind, TrackerRecord } from './tracker-records'
import { refOf, flagOf, textOf, isAlive, stampOf, valueOf, numberOf } from './tracker-records'
import { cardDayOf } from './tracker-subtasks'

/**
 * Дерево доски поверх записей: кто чей ребёнок и в каком пространстве запись. Родитель - поле
 * записи (лист → space, колонка → flow, карточка → group, подзадача и комментарий → card, файл → comment),
 * поэтому перенос - правка одного поля, а дерево строится заново на каждый взгляд. Кто кого ждёт
 * (ADR 0230) - не родство: поле blockedBy карточки, его читают waitsFor и waitingFor.
 *
 * Лист - запись вида project (ADR 0289): вид записи облака не меняется. Поля-родители тоже прежние,
 * чтобы встречная правка старой версии IDE спорила с переводом, а не ложилась рядом: в flow колонки
 * лежит id листа, в group карточки - id колонки или, на недельном листе, самого листа. Запись flow
 * бывает только прежней: healLists переводит поток в лист, а сама она остаётся, и доска её не видит.
 */

/** Поле-родитель записи каждого вида. */
const PARENT_FIELD: Record<Exclude<RecordKind, 'space'>, string> = {
  project: 'space',
  flow: 'project',
  group: 'flow',
  card: 'group',
  subtask: 'card',
  comment: 'card',
  file: 'comment',
}

/** Насколько глубоко идёт цепочка родителей: битые записи не дадут зациклить. */
const MAX_DEPTH = 8

export type Ranked = { id: string; rank: string; record: TrackerRecord }

const rankedOf = (record: TrackerRecord): Ranked => ({
  id: record.id,
  rank: textOf(record, 'rank'),
  record,
})

/** id карточек из поля blockedBy записи: только строки, без повторов. */
export const blockerIdsOf = (record: TrackerRecord): string[] => {
  const value = valueOf(record, 'blockedBy')

  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
    : []
}

const doneAtOf = ({ record }: Ranked): number => numberOf(record, 'doneAt') ?? 0

/**
 * Задачи сверху вниз, как их видят: открытые по месту, за ними сделанные, свежая первой (ADR 0295).
 * Место сделанной не меняется: снятая галочка возвращает её туда, где она стояла.
 */
export const doneLast = (tasks: readonly Ranked[]): Ranked[] => [
  ...tasks.filter(({ record }) => !flagOf(record, 'done')),
  ...tasks.filter(({ record }) => flagOf(record, 'done')).sort((a, b) => doneAtOf(b) - doneAtOf(a)),
]

export class TrackerTree {
  private readonly byId = new Map<string, TrackerRecord>()
  private readonly kids = new Map<string, TrackerRecord[]>()
  /** Кто ждёт карточку - один проход на дерево, а не на каждый вопрос. */
  private waiting: Map<string, TrackerRecord[]> | null = null

  constructor(records: Iterable<TrackerRecord>) {
    for (const record of records) {
      this.byId.set(record.id, record)

      const parent = this.parentOf(record)

      if (parent) this.kids.set(parent, [...(this.kids.get(parent) ?? []), record])
    }
  }

  get(id: string): TrackerRecord | undefined {
    return this.byId.get(id)
  }

  /** Живая запись нужного вида или undefined. */
  alive(id: string, kind: RecordKind): TrackerRecord | undefined {
    const record = this.byId.get(id)

    return isAlive(record) && record.kind === kind ? record : undefined
  }

  /** Все записи вида (и удалённые): для пространств и проверок. */
  all(kind: RecordKind): TrackerRecord[] {
    return [...this.byId.values()].filter((record) => record.kind === kind)
  }

  /** Сколько пространств держат хотя бы одну живую карточку на живой доске. */
  busySpaces(): number {
    const spaces = new Set<string>()

    for (const card of this.all('card')) {
      let top: TrackerRecord | undefined = card

      // Карточка → колонка → лист → пространство: вверх, пока всё живо.
      while (top && isAlive(top) && top.kind !== 'space')
        top = this.byId.get(this.parentOf(top) ?? '')

      if (top && isAlive(top)) spaces.add(top.id)
    }

    return spaces.size
  }

  /** Живые дети нужного вида по месту. */
  children(parentId: string, kind: RecordKind): Ranked[] {
    return (this.kids.get(parentId) ?? [])
      .filter((record) => isAlive(record) && record.kind === kind)
      .map(rankedOf)
      .sort(byRank)
  }

  /**
   * Задачи группы сверху вниз, как на доске: сделанные - внизу. В колонке сделанного сделано всё, и
   * порядок там - по месту: свежая встаёт первой сама, остальные двигают рукой (ADR 0289).
   */
  tasks(groupId: string): Ranked[] {
    const slots = this.slots(groupId)

    return this.isDoneColumn(groupId) ? slots : doneLast(slots)
  }

  /** Колонка сделанного (ADR 0289); день и обычная колонка - нет. */
  isDoneColumn(groupId: string): boolean {
    const column = this.alive(groupId, 'group')

    return column !== undefined && flagOf(column, 'done')
  }

  /**
   * День, в котором карточка стоит на недельном листе (ADR 0289, 0296): срок или ближайшая
   * неотмеченная подзадача; null - среди карточек без срока. Считается каждый раз: правка меняет
   * записи на месте.
   */
  dateOf(record: TrackerRecord): string | null {
    return cardDayOf(this, record)?.date ?? null
  }

  /**
   * Задачи группы по их местам, вместе с местами сделанных: колонки канбана или дня недельного листа
   * (день карточки - dateOf). Место для вставки считают по этому списку, а не по tasks: там
   * места идут не по возрастанию.
   */
  slots(groupId: string): Ranked[] {
    const day = dayGroupOf(groupId)

    return day
      ? this.children(day.listId, 'card').filter(({ record }) => this.dateOf(record) === day.date)
      : this.children(groupId, 'card')
  }

  /** Живые карточки, которых ждёт карточка, по порядку её поля (удалённую ждать незачем). */
  waitsFor(cardId: string): TrackerRecord[] {
    const card = this.byId.get(cardId)

    return (card ? blockerIdsOf(card) : []).flatMap((id) => {
      const one = this.alive(id, 'card')

      return one ? [one] : []
    })
  }

  /** Живые карточки, которые ждут эту. */
  waitingFor(cardId: string): TrackerRecord[] {
    if (!this.waiting) {
      this.waiting = new Map()

      for (const record of this.byId.values()) {
        if (record.kind !== 'card' || !isAlive(record)) continue

        for (const id of blockerIdsOf(record))
          this.waiting.set(id, [...(this.waiting.get(id) ?? []), record])
      }
    }

    return this.waiting.get(cardId) ?? []
  }

  /**
   * Ждёт ли from (сама или через тех, кого ждёт) карточку target: тогда target не может ждать from
   * - обе ждали бы друг друга вечно. Удалённые звенья цепочку не держат.
   */
  reaches(from: string, target: string): boolean {
    const seen = new Set<string>()
    const walk = (id: string): boolean => {
      if (id === target) return true
      if (seen.has(id)) return false

      seen.add(id)

      return this.waitsFor(id).some((one) => walk(one.id))
    }

    return walk(from)
  }

  /** Пространство записи по цепочке родителей (и у удалённой записи тоже). */
  spaceOf(id: string): string | null {
    let current = this.byId.get(id)

    for (let depth = 0; current && depth < MAX_DEPTH; depth += 1) {
      if (current.kind === 'space') return current.id

      const parent = this.parentOf(current)

      if (!parent) return null

      current = this.byId.get(parent)
    }

    return null
  }

  /** Ближайший предок нужного вида (и у удалённой записи тоже). */
  ancestor(id: string, kind: RecordKind): TrackerRecord | null {
    let current = this.byId.get(id)

    for (let depth = 0; current && depth < MAX_DEPTH; depth += 1) {
      if (current.kind === kind) return current

      const parent = this.parentOf(current)

      current = parent ? this.byId.get(parent) : undefined
    }

    return null
  }

  /** Предки записи снизу вверх до пространства (и удалённые тоже). */
  ancestors(id: string): TrackerRecord[] {
    const out: TrackerRecord[] = []
    let current = this.byId.get(id)

    for (let depth = 0; current && depth < MAX_DEPTH; depth += 1) {
      const parent = this.parentOf(current)
      const next = parent ? this.byId.get(parent) : undefined

      if (!next || out.includes(next)) break

      out.push(next)
      current = next
    }

    return out
  }

  /**
   * Живые потомки записи (для удаления каскадом). Подзадач среди них нет (ADR 0296): под удалённой
   * карточкой их и так не видно, а живыми они возвращаются вместе с ней, кто бы её ни вернул, -
   * «Undo», встречная правка или прежняя версия IDE, которая о них не знает.
   */
  descendants(id: string): string[] {
    const out: string[] = []
    const walk = (parentId: string, depth: number) => {
      if (depth > MAX_DEPTH) return

      for (const child of this.kids.get(parentId) ?? []) {
        if (!isAlive(child) || child.kind === 'subtask') continue

        out.push(child.id)
        walk(child.id, depth + 1)
      }
    }

    walk(id, 0)

    return out
  }

  /**
   * Комментарии и файлы, удалённые вместе с карточкой: их отметка позже её удаления (removed), а не
   * раньше. Подзадачи вместе с ней не удаляются - удалённую позже убрал человек.
   */
  removedWith(id: string, removed: string): string[] {
    return (this.kids.get(id) ?? []).flatMap((child) => [
      ...(flagOf(child, 'deleted') &&
      child.kind !== 'subtask' &&
      stampOf(child, 'deleted') > removed
        ? [child.id]
        : []),
      ...this.removedWith(child.id, removed),
    ])
  }

  private parentOf(record: TrackerRecord): string | null {
    return record.kind === 'space' ? null : refOf(record, PARENT_FIELD[record.kind])
  }
}
