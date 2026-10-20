import type { ScenariosView } from '@shared/claude-scenario-view'
import type { Scenario } from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

import type {
  ProjectRef,
  ScheduledHour,
  ScenariosConfirm,
  ScenariosOverlay,
} from '../scenarios.types'

export type ScenarioOverlayProps = {
  project: Project
  /** Хаб проекта; undefined - ещё не пришёл. */
  view: ScenariosView | undefined
}

/** Открытая форма одного вида - со всем, что она несёт. */
export type OverlayOf<Kind extends ScenariosOverlay['kind']> = Extract<
  ScenariosOverlay,
  { kind: Kind }
>

export type NewScenarioFormProps = {
  project: ProjectRef
  /** Есть ли куда положить проектный сценарий; нет - только личная полка. */
  canShare: boolean
}

export type StartFormProps = { project: ProjectRef; over: OverlayOf<'start'> }

export type QueueFormProps = {
  project: ProjectRef
  view: ScenariosView | undefined
  over: OverlayOf<'queue'>
}

export type WhenFormProps = { project: ProjectRef; over: OverlayOf<'when'> }

export type HubHelpProps = { project: ProjectRef }

export type ConfirmScenarioProps = {
  project: ProjectRef
  what: ScenariosConfirm
  /** Сколько записей в очереди - их называет вопрос «Empty the queue?». */
  waiting: number
}

export type DraftWaitProps = {
  /** Когда модель начала писать (мс) - от него считается ожидание. */
  since: number
}

export type InputFieldsProps = {
  scenario: Scenario
  values: Record<string, string>
  onChange: (values: Record<string, string>) => void
}

/** Вариант выбора строкой: что выбирают и что из этого выйдет. */
export type ChoiceRow<Id extends string> = {
  id: Id
  label: string
  note: string
  disabled?: boolean | undefined
}

export type ChoiceRowsProps<Id extends string> = {
  /** Подпись группы капсом над строками и имя для скринридера. */
  label: string
  items: readonly ChoiceRow<Id>[]
  value: Id
  /** Вся группа недоступна - пока модель пишет сценарий. */
  disabled?: boolean | undefined
  onChange: (id: Id) => void
}

export type HourPickerProps = {
  hour: ScheduledHour
  onChange: (hour: ScheduledHour) => void
}
