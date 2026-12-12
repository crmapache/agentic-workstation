/** Что человек успел услышать из ответа модели, который перебил. */
export type FloorHeard = { itemId: string; text: string }

/** Слово человека у рта: id - для тех, кто ждёт голоса (drained), и что он успел услышать. */
export type Floor = { id: string; heard: FloorHeard | null }

/**
 * Слово человека у рта звонка (ADR 0187): есть ли оно, под каким id его ждут показ и действия, и
 * что человек успел услышать из ответа модели, когда заговорил. Своя фраза звонка («понял») в
 * услышанное не идёт - её модель не писала.
 */
export class MouthFloor {
  private floor: Floor | null = null
  private count = 0

  get isOn(): boolean {
    return this.floor !== null
  }

  /** Id слова для ждущих голоса; слова нет - null. */
  get id(): string | null {
    return this.floor?.id ?? null
  }

  /** Человек заговорил; уже говорит - false, второе слово не начинается. */
  take(heard: FloorHeard | null): boolean {
    if (this.floor) return false

    this.floor = { id: this.next(), heard }

    return true
  }

  /** Слово решилось: какое оно было; не было - null. */
  end(): Floor | null {
    const { floor } = this

    this.floor = null

    return floor
  }

  /**
   * «Стоп» посреди слова человека: ждавшие прежнего id узнают об обрыве, услышанное отдаётся один
   * раз, а слово остаётся - человек ещё говорит, и новое ждёт его реплики.
   */
  renew(): Floor | null {
    const { floor } = this

    if (floor) this.floor = { id: this.next(), heard: null }

    return floor
  }

  private next(): string {
    this.count += 1

    return `floor:${this.count}`
  }
}
