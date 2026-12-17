import type { TrackerCard, TrackerBoard, TrackerGroup } from '@shared/tracker'

/**
 * Поле «Waits for» в правке карточки (ADR 0230). value - id карточек, которых она ждёт; card -
 * открытая карточка (null - новая): её саму и тех, кто ждёт её, выбрать нельзя.
 */
export type WaitsForFieldProps = {
  value: readonly string[]
  board: TrackerBoard
  card: TrackerCard | null
  onChange: (value: string[]) => void
}

/** Карточка доски с группой, где она стоит: вариант выбора с подписью группы. */
export type BoardSpot = { card: TrackerCard; group: TrackerGroup }
