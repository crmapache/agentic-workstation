import type { TrackerCard, TrackerBoard, TrackerGroup, TrackerObstacle } from '@shared/tracker'

/**
 * Поле «Waits for» в правке карточки (ADR 0230, 0274). value - id карточек, которых она ждёт;
 * obstacles - чего ещё она ждёт, словами; card - открытая карточка (null - новая): её саму и тех, кто
 * ждёт её, выбрать нельзя.
 */
export type WaitsForFieldProps = {
  value: readonly string[]
  obstacles: readonly TrackerObstacle[]
  board: TrackerBoard
  card: TrackerCard | null
  onChange: (value: string[]) => void
  onObstacles: (obstacles: TrackerObstacle[]) => void
}

/** Карточка доски с группой, где она стоит: вариант выбора с подписью группы. */
export type BoardSpot = { card: TrackerCard; group: TrackerGroup }

/** Вариант под полем: набранное как есть - обстоятельством, или карточка доски. */
export type WaitOption = { kind: 'text'; text: string } | ({ kind: 'card' } & BoardSpot)

/** Чип выбранного: подпись, ждать ли ещё и крестик. */
export type WaitChipProps = {
  title: string
  /** Номер карточки (null - ещё не выдан); у обстоятельства номера не бывает - нет поля. */
  number?: number | null | undefined
  done: boolean
  onRemove: () => void
}
