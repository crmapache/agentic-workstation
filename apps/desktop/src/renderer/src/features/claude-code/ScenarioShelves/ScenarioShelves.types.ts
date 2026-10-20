import type { DragEvent, KeyboardEvent } from 'react'

import type { RunSummary } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'
import type { Scenario, ScenarioScope, ScenarioSchedule } from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

import type { ScenarioFacts } from '../scenarios-shelves-facts.utils'
import type { RowBox, ShelfMove, ShelfPlace, Arrangement } from '../scenarios-shelves.utils'

export type ScenarioShelvesProps = {
  project: Project
  view: ScenariosView
  /** Идущие прогоны проекта: строка показывает свои. */
  live: readonly RunSummary[]
}

/** Раскладка, снятая в начале жеста, - по ней решается, куда ляжет строка. */
export type DragFrame = {
  /** Остальные строки обеих полок - от верха полок. */
  rows: RowBox[]
  /** Середина заголовка второй полки; null - полка одна. */
  boundary: number | null
  /** Верх места несомой строки. */
  origin: number
}

/** Точка на экране (клиентские координаты окна). */
export type DragPoint = { x: number; y: number }

/** Несомая строка: какая, её рост, за какое место взяли и куда легла бы сейчас. */
export type Carried = {
  key: string
  from: ScenarioScope
  height: number
  /** Ширина строки: копия за рукой - ровно её размера. */
  width: number
  /** Где рука держит строку - от её верха. */
  grab: number
  /** Где рука держит строку - от её левого края. */
  grabX: number
  /** Где была рука в начале жеста: копия стоит там до первого движения. */
  at: DragPoint
  start: Arrangement
  place: ShelfPlace
  frame: DragFrame
}

/** Отпущенное рисуется сразу и держится, пока не придёт список, поверх которого его положили. */
export type Landed = { over: readonly Scenario[]; arrangement: Arrangement }

export type ArrangeOptions = {
  shown: Arrangement
  canShare: boolean
  /** Отпущенное уже пришло списком главного процесса - фокус ручки можно отпустить. */
  settled: boolean
  onMove: (end: Arrangement, move: ShelfMove) => void
}

/** Ручка строки: тянуть мышью, стрелками с Option - на место выше или ниже. */
export type GripHandlers = {
  onDragStart: (event: DragEvent<HTMLElement>, key: string) => void
  onDragEnd: () => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>, key: string) => void
}

/** Всё, что строка делает со сценарием: двери в формы поверх хаба и прямые действия. */
export type ShelfActions = {
  edit: (scenario: Scenario) => void
  run: (scenario: Scenario) => void
  queue: (scenario: Scenario) => void
  when: (scenario: Scenario) => void
  duplicate: (scenario: Scenario) => void
  remove: (scenario: Scenario) => void
  openRun: (runId: string) => void
  create: (scope: ScenarioScope) => void
}

/** Общее для всех строк обеих полок - одним пакетом, а не десятком пропсов насквозь. */
export type ShelfKit = {
  view: ScenariosView
  live: readonly RunSummary[]
  marks: Record<string, string>
  actions: ShelfActions
  grip: GripHandlers
  movable: (key: string) => boolean
}

export type ShelfProps = {
  scope: ScenarioScope
  /** Строки полки по порядку (несомая тоже - она остаётся в своём списке, спрятанной). */
  keys: readonly string[]
  byKey: ReadonlyMap<string, Scenario>
  carried: Pick<Carried, 'key' | 'height'> | null
  /** Место под несомую строку среди остальных; null - она не над этой полкой. */
  slot: number | null
  kit: ShelfKit
}

export type ShelfRowProps = {
  scenario: Scenario
  rowKey: string
  /** Полка, на которой строка нарисована: её рельса. Посреди переноса - не всегда та, где файл. */
  shelf: ScenarioScope
  /** Строку несут: её место показывает пустая рамка, сама она спрятана. */
  hidden: boolean
  kit: ShelfKit
}

export type LiftedRowProps = {
  carried: Carried
  scenario: Scenario
  kit: ShelfKit
}

export type ShelfGripProps = {
  rowKey: string
  shelf: ScenarioScope
  id: string
  kit: ShelfKit
}

export type ShelfFactsProps = { facts: ScenarioFacts }

export type ShelfHoursProps = { hours: readonly ScenarioSchedule[] }

export type ShelfRowActionsProps = {
  scenario: Scenario
  facts: ScenarioFacts
  hours: readonly ScenarioSchedule[]
  queued: number
  actions: ShelfActions
}

export type ShelfRunsProps = {
  runs: readonly RunSummary[]
  marks: Record<string, string>
  onOpen: (runId: string) => void
}

export type ShelfSlotProps = {
  height: number
  /** Класс рельсы полки, куда строка ляжет; нет - пустая полка посреди жеста. */
  rail?: string | undefined
}

export type EmptyShelfProps = { scope: ScenarioScope; onCreate: (scope: ScenarioScope) => void }
