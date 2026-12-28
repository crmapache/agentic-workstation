import { entryText } from './ax-snapshot'
import type { SnapshotEntry } from './ax-snapshot'

/**
 * Что поменялось между двумя снимками одного документа (ADR 0301). Строки узнаются по ссылкам
 * элементов (ref-book.ts), а не по тексту: «строка стала другой» и «это другая строка» - разное.
 * Новое, новый вид и пропавшее стоят под своим элементом, порядок соседей - отдельной строкой.
 * Чистая функция - держит тест.
 */

type DiffSide = { entries: readonly SnapshotEntry[]; truncated: boolean }

/** Пропавшее модель уже видела: ей нужна ссылка и чем это было, а не весь текст. */
const GONE_MAX = 80

/** Пропало под одним элементом больше - дальше только ссылки, одной строкой. */
const GONE_LINES = 5

/** Элемент, под которым стоит перемена, модель знает по ссылке: роль и начало имени - напомнить. */
const PLACE_MAX = 50

const clip = (text: string, max = GONE_MAX): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

const placeText = ({ line, ref }: SnapshotEntry): string => {
  const [title = ''] = line.slice(2).split(/ \[| ?: /)

  return `${clip(title, PLACE_MAX)}${ref ? ` [ref=${ref}]` : ''}`
}

/** Дети по родителю - в порядке снимка. */
const childrenOf = (entries: readonly SnapshotEntry[]): Map<string | null, SnapshotEntry[]> => {
  const children = new Map<string | null, SnapshotEntry[]>()

  for (const entry of entries) {
    const siblings = children.get(entry.parent)

    if (siblings) siblings.push(entry)
    else children.set(entry.parent, [entry])
  }

  return children
}

/**
 * Текст без ссылки, который страница перерисовала новым узлом: под тем же элементом такой же или
 * стоящий на том же месте - это он же. Ответ - key нового узла → key прежнего.
 */
const sameTexts = (
  before: Map<string | null, SnapshotEntry[]>,
  after: Map<string | null, SnapshotEntry[]>,
): Map<string, string> => {
  const same = new Map<string, string>()

  for (const [parent, now] of after) {
    const was = before.get(parent)

    if (!was) continue

    const nowKeys = new Set(now.map(({ key }) => key))
    const wasKeys = new Set(was.map(({ key }) => key))
    const gone = was.filter(({ ref, key }) => ref === null && !nowKeys.has(key))
    const fresh = now.filter(({ ref, key }) => ref === null && !wasKeys.has(key))
    const isEven = gone.length === fresh.length

    for (const entry of fresh) {
      const index = gone.findIndex(({ line }) => line === entry.line)
      const [match] = index >= 0 ? gone.splice(index, 1) : []

      if (match) same.set(entry.key, match.key)
    }

    // Столько же строк, сколько было, - это они с новым текстом, а не «одна пропала, другая пришла».
    if (isEven) {
      const rest = fresh.filter(({ key }) => !same.has(key))

      for (const [index, entry] of rest.entries()) {
        const match = gone[index]

        if (match) same.set(entry.key, match.key)
      }
    }
  }

  return same
}

/** Перемены под одним элементом. */
type Group = { lines: string[]; gone: { entry: SnapshotEntry; inside: number }[]; order: string }

class Changes {
  private readonly groups = new Map<string | null, Group>()

  of(parent: string | null): Group {
    const known = this.groups.get(parent)

    if (known) return known

    const group: Group = { lines: [], gone: [], order: '' }

    this.groups.set(parent, group)

    return group
  }

  /** Текст перемен: элементы - в порядке нынешнего снимка. */
  text(now: Map<string, SnapshotEntry>): string {
    const places = [null, ...now.keys()].filter((key) => this.groups.has(key))

    return places
      .flatMap((key) => {
        const place = key === null ? undefined : now.get(key)
        const { lines, gone, order } = this.of(key)
        const shown = gone.length > GONE_LINES ? gone.slice(0, GONE_LINES - 1) : gone
        const rest = gone.slice(shown.length)

        return [
          place ? `in ${placeText(place)}:` : 'at the top level of the page:',
          ...lines,
          ...shown.map(
            ({ entry, inside }) =>
              `x ${clip(entry.line)}${inside ? ` (and ${inside} inside it)` : ''}`,
          ),
          ...(rest.length
            ? [`x ${rest.map(({ entry }) => entry.ref ?? clip(entry.line)).join(', ')}`]
            : []),
          ...(order ? [`order now: ${order}`] : []),
        ]
      })
      .join('\n')
  }
}

/** Соседи, которые были и остались под тем же элементом, стоят в другом порядке. */
const isReordered = (
  was: readonly SnapshotEntry[],
  now: readonly SnapshotEntry[],
  oldKey: (entry: SnapshotEntry) => string,
): boolean => {
  const places = new Map(was.map(({ key }, index) => [key, index]))
  const order = now.flatMap((entry) => places.get(oldKey(entry)) ?? [])

  return order.some((place, index) => index > 0 && place < (order[index - 1] ?? 0))
}

/**
 * Что нового в after против before; ничего - пустая строка. Знаки строк: «+» - новое, «~» -
 * поменялось (строка - какой стала), «x» - пропало.
 */
export const diffSnapshots = (before: DiffSide, after: DiffSide): string => {
  const wasChildren = childrenOf(before.entries)
  const nowChildren = childrenOf(after.entries)
  const was = new Map(before.entries.map((entry) => [entry.key, entry]))
  const now = new Map(after.entries.map((entry) => [entry.key, entry]))
  const renamed = sameTexts(wasChildren, nowChildren)
  const oldKey = ({ key }: SnapshotEntry) => renamed.get(key) ?? key
  const alive = new Set(after.entries.map(oldKey))
  const changes = new Changes()
  const { entries } = after

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] as SnapshotEntry
    const old = was.get(oldKey(entry))

    if (old && old.parent === entry.parent) {
      if (old.line !== entry.line) changes.of(entry.parent).lines.push(`~ ${entry.line}`)

      continue
    }

    // Новое или переехавшее - целиком, со всем, что внутри: так его и показал бы полный снимок.
    const { lines } = changes.of(entry.parent)
    const next = nextKept(nowChildren.get(entry.parent) ?? [], entry, (sibling) => {
      const known = was.get(oldKey(sibling))

      return known !== undefined && known.parent === sibling.parent
    })
    let inside = entry

    for (let at = index; ; at += 1) {
      const text = entryText({ ...inside, depth: inside.depth - entry.depth })

      lines.push(`+ ${text}${at === index && next ? ` (before ${next})` : ''}`)

      const following = entries[at + 1]

      if (!following || following.depth <= entry.depth) {
        index = at
        break
      }

      inside = following
    }
  }

  for (const { entry, inside } of goneFrom(before.entries, alive, after, was, oldKey)) {
    changes.of(entry.parent).gone.push({ entry, inside })
  }

  for (const [parent, siblings] of nowChildren) {
    const kept = wasChildren.get(parent)

    if (kept && isReordered(kept, siblings, oldKey)) {
      changes.of(parent).order = siblings.flatMap(({ ref }) => ref ?? []).join(' ')
    }
  }

  return changes.text(now)
}

/** Перед каким прежним соседом встало новое; дальше прежних нет - null: оно в конце. */
const nextKept = (
  siblings: readonly SnapshotEntry[],
  entry: SnapshotEntry,
  isKept: (sibling: SnapshotEntry) => boolean,
): string | null =>
  siblings.slice(siblings.indexOf(entry) + 1).find((sibling) => sibling.ref && isKept(sibling))
    ?.ref ?? null

/**
 * Что пропало: верхние строки и сколько было внутри каждой. Не пропало, а неизвестно - то, что
 * нынешний снимок не показал: хвост за пределом объёма и содержимое фрейма, который не прочёлся.
 */
const goneFrom = (
  before: readonly SnapshotEntry[],
  alive: ReadonlySet<string>,
  after: DiffSide,
  was: ReadonlyMap<string, SnapshotEntry>,
  oldKey: (entry: SnapshotEntry) => string,
): { entry: SnapshotEntry; inside: number }[] => {
  const unread = new Set(after.entries.flatMap((entry) => (entry.isUnread ? oldKey(entry) : [])))
  const lastSeen = after.truncated
    ? before.findLastIndex(({ key }) => alive.has(key))
    : before.length - 1
  const tops = new Map<string, { entry: SnapshotEntry; inside: number }>()
  /** Верхняя пропавшая строка, внутри которой стоит эта; непрочитанный фрейм над ней - 'unread'. */
  const over = (entry: SnapshotEntry): string | null => {
    let top: string | null = null

    for (let key = entry.parent; key !== null; key = was.get(key)?.parent ?? null) {
      if (unread.has(key)) return 'unread'
      if (!alive.has(key)) top = key
    }

    return top
  }

  for (const entry of before.slice(0, lastSeen + 1)) {
    if (alive.has(entry.key)) continue

    const top = over(entry)

    if (top === null) tops.set(entry.key, { entry, inside: 0 })
    else if (tops.has(top)) (tops.get(top) as { inside: number }).inside += 1
  }

  return [...tops.values()]
}
