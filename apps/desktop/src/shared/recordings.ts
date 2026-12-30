import type { LiveSource } from '@agentic-workstation/live-view/view'

/**
 * Записи того, что ИИ делал в браузере и на экране (ADR 0311): карточка в ленте и проигрыватель. Лежат
 * только на этом компьютере.
 */
export type Recording = {
  id: string
  projectPath: string
  /** Вызов инструмента, под которым запись стоит в ленте (tool_use_id). */
  anchor: string
  sources: LiveSource[]
  /** Последняя страница записи; работали только на экране - пусто. */
  title: string
  host: string
  startedAt: number
  /** Длина без долгих пауз. */
  durationMs: number
  /** Место обложки в файле; записи больше нет - null. */
  poster: readonly [from: number, to: number] | null
  /** Файл на месте. Нет - срок вышел, место кончилось или файл пропал: карточка так и говорит. */
  isAvailable: boolean
}

/** Сколько записей и места они занимают - для настроек. */
export type RecordingsUsage = { count: number; bytes: number }

/** За одно чтение - не больше: отрезок записи укладывается с большим запасом. */
export const RECORDING_READ_MAX = 16 * 1024 * 1024
