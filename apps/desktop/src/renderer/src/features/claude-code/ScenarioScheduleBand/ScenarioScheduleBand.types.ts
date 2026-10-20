import type { ScenariosView } from '@shared/claude-scenario-view'
import type { Project } from '@shared/workspace'

import type { TimetableRow as Row } from '../scenarios-hours.utils'

export type ScenarioScheduleBandProps = { project: Project; view: ScenariosView }

/** Что делают со строкой расписания: поправить, удалить, запустить пропущенный час сейчас. */
export type TimetableRowActions = {
  onEdit: (row: Row) => void
  onRemove: (row: Row) => void
  onRunNow: (row: Row) => void
}

export type TimetableDayProps = TimetableRowActions & {
  /** Заголовок дня: Today, Tomorrow или день недели с датой; нет - строки без заголовка. */
  title?: string | undefined
  /** Дата рядом с Today и Tomorrow. */
  note?: string | undefined
  rows: readonly Row[]
  now: number
}

export type TimetableRowProps = TimetableRowActions & { row: Row; now: number }
