/**
 * Живая картинка работы ИИ (ADR 0310) и её записи (ADR 0311) на проводе. Кадры живой картинки едут
 * телом кадра (picture-frame.ts), здесь - слова вокруг них.
 */

/**
 * Что в окошке разговора. source - browser или computer, state - live, paused (человек поставил ИИ на
 * паузу), resting (ИИ отошёл, стоит последний кадр). title и host - страница; у экрана пусты.
 */
export type LiveWire = { source: string; state: string; title: string; host: string }

/** Запись в ленте: стоит под вызовом anchor. isAvailable false - файла у IDE больше нет. */
export type RecordingWire = {
  id: string
  anchor: string
  title: string
  host: string
  durationMs: number
  /** Место обложки в файле записи; записи нет - null. */
  poster: readonly [from: number, to: number] | null
  isAvailable: boolean
}

/** Карта записи: отрезки [время, место в файле] - по ним проигрыватель просит куски. */
export type RecordingMapWire = {
  durationMs: number
  bytes: number
  segments: (readonly [at: number, offset: number])[]
}

/** Больше за одно чтение IDE не отдаёт: base64 куска должен влезть в один кадр релея. */
export const RECORDING_CHUNK_BYTES = 150 * 1024
