import type {
  Scenario,
  ScenarioCode,
  ScenarioScope,
  ScenarioRepeat,
} from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

/**
 * Словарь хаба сценариев (view.ts в ACC): какой из его вопросов на экране, что открыто поверх,
 * где стоит редактор. Всё это - в сторе, а не в компоненте: вкладка размонтируется от взгляда
 * на соседнюю, и набранное описание или наполовину написанный сценарий пропали бы.
 */

/** Четыре вопроса хаба: что есть, что идёт, что выстроено в очередь, что будет в свой час. */
export type ScenariosBand = 'scenarios' | 'runs' | 'queue' | 'schedule'

/** Час, как его держит форма: минуты от полуночи, ритм и день недели. */
export type ScheduledHour = { at: number; repeat: ScenarioRepeat; weekday: number }

/** Что открыто поверх хаба: форма на своём слое, а не карточка внутри списка. */
export type ScenariosOverlay =
  | { kind: 'none' }
  | { kind: 'new' }
  | { kind: 'start'; scenario: Scenario; values: Record<string, string> }
  | { kind: 'queue'; scenario: Scenario; values: Record<string, string>; afterSuccess: boolean }
  | {
      kind: 'when'
      scenario: Scenario
      scheduleId: string
      hour: ScheduledHour
      values: Record<string, string>
    }
  | { kind: 'help' }
  | { kind: 'confirm'; what: ScenariosConfirm }

/** Что спрашивают перед необратимым: удалить сценарий, прогон, час; остановить; очистить очередь. */
export type ScenariosConfirm =
  | { kind: 'deleteScenario'; scenario: Scenario }
  | { kind: 'deleteRun'; runId: string; name: string }
  | { kind: 'deleteHour'; scheduleId: string; name: string }
  | { kind: 'stopRun'; runId: string; name: string }
  | { kind: 'clearQueue' }

/** Где стоит редактор: что держит правая часть. Карточка - внутри своего этапа. */
export type EditorPlace =
  | { part: 'name' }
  | { part: 'head' }
  | { part: 'inputs' }
  | { part: 'stage'; stageId: string; cardId?: string | undefined }

/** Сценарий в редакторе: черновик, новый ли, где стоит, откуда взят (полка и id) - для переноса. */
export type ScenarioEdit = {
  draft: Scenario
  fresh: boolean
  at: EditorPlace
}

/** Хаб одного проекта. */
export type ScenariosHub = {
  band: ScenariosBand
  over: ScenariosOverlay
  edit: ScenarioEdit | null
  /** Описание нового сценария и полка - живут дольше формы. */
  description: string
  newScope: ScenarioScope
  /** Модель пишет черновик: номер запроса и когда начала - форма считает ожидание вслух. */
  drafting: { id: string; since: number } | null
  draftError: string
  /** Сколько прошлых прогонов раскрыто: только растёт, пока человек не свернёт сам. */
  shownRuns: number
  /** Последний отказ главного процесса - плашкой над хабом. */
  outcome: ScenarioCode | null
}

/** Что открыто на вкладке прогона: лента прогона или лог одного шага. */
export type RunPage = { kind: 'timeline' } | { kind: 'log'; key: string; conversationId: string }

/** Проект для запросов: id вкладки проекта (каналы) и путь (ключи кэша - события несут его). */
export type ProjectRef = Pick<Project, 'id' | 'rootPath'>
