/** Потолки сборки сообщения из частей (как RemoteParts в ACC). */
export const MAX_CHARS = 4 * 1024 * 1024

export const MAX_PARTS = 40

export const MAX_IN_FLIGHT = 2

export const PATIENCE_MS = 3 * 60_000

const PART_ID = /^[A-Za-z0-9_-]{1,64}$/

/** Частями может прийти только сообщение: всё прочее влезает в кадр многократно. */
const MAY_BE_LARGE = new Set(['prompt', 'queuePrompt'])

export type PartOutcome =
  { kind: 'waiting' } | { kind: 'whole'; text: string } | { kind: 'refused'; why: string }

type Assembly = {
  count: number
  startedAt: number
  slices: (string | null)[]
  arrived: number
  chars: number
}

/**
 * Сообщение тяжелее кадра (почти всегда фото с телефона) приходит кусками своего же
 * текста по 192 КБ; здесь они склеиваются и идут в ту же дверь, что и целое сообщение.
 */
export class RemoteParts {
  private readonly building = new Map<string, Assembly>()

  constructor(private readonly clock: () => number = Date.now) {}

  take(deviceId: string, payload: Record<string, unknown>): PartOutcome {
    const now = this.clock()

    for (const [key, assembly] of this.building) {
      if (now - assembly.startedAt > PATIENCE_MS) this.building.delete(key)
    }

    const { id, i: index, n: count, d: slice } = payload

    if (typeof id !== 'string' || !PART_ID.test(id) || typeof slice !== 'string') {
      return { kind: 'refused', why: 'a part without its fields' }
    }

    if (typeof count !== 'number' || !Number.isInteger(count) || count < 2 || count > MAX_PARTS) {
      return { kind: 'refused', why: 'a message claiming a wrong number of parts' }
    }

    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count) {
      return { kind: 'refused', why: 'a part out of range' }
    }

    const key = `${deviceId}\0${id}`
    const assembly = this.building.get(key) ?? this.begin(deviceId, key, count, now)

    if (assembly.count !== count) {
      this.building.delete(key)

      return { kind: 'refused', why: 'parts of one message disagree on how many there are' }
    }

    if (assembly.slices[index] !== null) return { kind: 'waiting' }

    assembly.chars += slice.length

    if (assembly.chars > MAX_CHARS) {
      this.building.delete(key)

      return { kind: 'refused', why: 'a message over the size limit' }
    }

    assembly.slices[index] = slice
    assembly.arrived += 1

    if (assembly.arrived < count) return { kind: 'waiting' }

    this.building.delete(key)

    return { kind: 'whole', text: assembly.slices.join('') }
  }

  forget(deviceId: string): void {
    for (const key of this.building.keys())
      if (key.startsWith(`${deviceId}\0`)) this.building.delete(key)
  }

  private begin(deviceId: string, key: string, count: number, now: number): Assembly {
    const mine = [...this.building.keys()].filter((entry) => entry.startsWith(`${deviceId}\0`))

    if (mine.length >= MAX_IN_FLIGHT && mine[0]) this.building.delete(mine[0])

    const assembly: Assembly = {
      count,
      startedAt: now,
      slices: Array<string | null>(count).fill(null),
      arrived: 0,
      chars: 0,
    }

    this.building.set(key, assembly)

    return assembly
  }
}

/** Собранное из частей - команда `cmd` с сообщением, и ничто другое. */
export const mayArriveInParts = (whole: unknown): boolean => {
  if (typeof whole !== 'object' || whole === null) return false

  const { k, b } = whole as { k?: unknown; b?: unknown }
  const type = typeof b === 'object' && b !== null ? (b as { type?: unknown }).type : undefined

  return k === 'cmd' && typeof type === 'string' && MAY_BE_LARGE.has(type)
}
