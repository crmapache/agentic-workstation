import { MINUTES_PER_DAY } from './stats.constants'

const BYTES = MINUTES_PER_DAY / 8

/**
 * Минуты дня, в которые в панели что-то шло, - бит на минуту. Время считается так, а не
 * суммой секунд: минута либо была, либо нет, и вторая отметка той же минуты ничего не
 * стоит. Поэтому источники складываются честно - идущий ход, сообщение, рука на клавиатуре
 * - и ни один не считает минуту, которую уже посчитал другой. Часы дня для тепловой карты
 * получаются из тех же битов даром.
 */
export class MinuteSet {
  private constructor(private readonly bits: Uint8Array) {}

  static empty(): MinuteSet {
    return new MinuteSet(new Uint8Array(BYTES))
  }

  /** Из строки файла; битая или длиннее дня - читается до края дня. */
  static decode(text: string): MinuteSet {
    const bytes = text ? Buffer.from(text, 'base64') : Buffer.alloc(0)
    const bits = new Uint8Array(BYTES)

    bits.set(bytes.subarray(0, BYTES))

    return new MinuteSet(bits)
  }

  mark(minute: number): void {
    if (!Number.isInteger(minute) || minute < 0 || minute >= MINUTES_PER_DAY) return

    const index = minute >> 3

    this.bits[index] = (this.bits[index] ?? 0) | (1 << (minute & 7))
  }

  has(minute: number): boolean {
    return (((this.bits[minute >> 3] ?? 0) >> (minute & 7)) & 1) === 1
  }

  /** Сколько минут дня отмечено. */
  count(): number {
    let total = 0

    for (const byte of this.bits) {
      let rest = byte

      while (rest) {
        total += rest & 1
        rest >>= 1
      }
    }

    return total
  }

  isEmpty(): boolean {
    return this.bits.every((byte) => byte === 0)
  }

  /** Отмеченные минуты по часам дня: 24 числа, полночь первой. */
  hours(): number[] {
    const out = Array.from({ length: 24 }, () => 0)

    for (let minute = 0; minute < MINUTES_PER_DAY; minute += 1) {
      if (this.has(minute)) out[Math.floor(minute / 60)] = (out[Math.floor(minute / 60)] ?? 0) + 1
    }

    return out
  }

  /**
   * Минуты, отмеченные хоть в одном из двух. Единственное в дне, что два проекта складывают
   * без двойного счёта: два агента в одну минуту - одна минута жизни, а не две.
   */
  union(other: MinuteSet): MinuteSet {
    return new MinuteSet(this.bits.map((byte, index) => byte | (other.bits[index] ?? 0)))
  }

  /** Строка для файла: 180 байт base64, у пустого дня - пусто. */
  encode(): string {
    return this.isEmpty() ? '' : Buffer.from(this.bits).toString('base64')
  }
}
