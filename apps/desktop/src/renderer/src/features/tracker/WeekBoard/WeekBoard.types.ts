import type { TrackerCard, TrackerList, TrackerGroup } from '@shared/tracker'

export type WeekBoardProps = { list: TrackerList }

/** День недели на листе: группа с карточками (и пустая) и раскрыт ли он. */
export type WeekDay = { group: TrackerGroup; isOpen: boolean }

/** Раскладка недели: дни, ширина раскрытой колонки и мелкие ли в ней карточки. */
export type WeekLayout = { days: WeekDay[]; column: number; isCompact: boolean }

export type WeekLayoutArgs = {
  days: readonly TrackerGroup[]
  /** Сегодня, `YYYY-MM-DD`. */
  today: string
  /** Ширина ряда с его полями, px; 0 - ещё не измерена. */
  width: number
  /** Размер текста: 1 - обычный. */
  scale: number
  /** Что человек сам свернул или развернул. */
  folded: Readonly<Record<string, boolean>>
}

/** Прошлая неделя строкой: сколько карточек по дням и сколько не сделано. */
export type PastWeek = { monday: string; counts: number[]; total: number; left: number }

export type WeekSheetProps = {
  monday: string
  days: readonly TrackerGroup[]
  today: string
  width: number
  /** Прошлая неделя, раскрытая из списка: нажатие на шапку сворачивает её обратно. */
  onCollapse?: (() => void) | undefined
}

export type DayColumnProps = {
  day: TrackerGroup
  today: string
  column: number
  isCompact: boolean
}

export type DayStripProps = {
  day: TrackerGroup
  today: string
  /** Раскрытых дней нет вовсе: полоски делят неделю поровну и стоят в одну строку. */
  isWide: boolean
}

export type WeekRailProps = {
  pastCount: number
  isPastOpen: boolean
  onTogglePast: () => void
  /** Несделанное из прошлых недель, которое можно перенести на сегодня. */
  left: readonly TrackerCard[]
  onMoveLeft: () => void
  undated: TrackerGroup
  isTrayOpen: boolean
  onToggleTray: () => void
}

export type PastWeeksProps = {
  weeks: readonly PastWeek[]
  opened: ReadonlySet<string>
  onToggle: (monday: string) => void
  daysOf: (monday: string) => TrackerGroup[]
  today: string
  width: number
}

export type PastLineProps = { week: PastWeek; onOpen: () => void }

export type UndatedTrayProps = { group: TrackerGroup }
