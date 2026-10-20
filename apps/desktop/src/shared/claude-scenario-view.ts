import type { ConversationFeed } from './claude-feed'
import type { RunSummary, ScenarioRun } from './claude-scenario-runs'
import type {
  Scenario,
  ScenarioCode,
  ScenarioSchedule,
  ScenarioQueueState,
} from './claude-scenarios'

/**
 * Что хаб сценариев проекта получает от главного процесса: полки, прошлые прогоны,
 * расписание и очередь. Идущие прогоны - отдельно и часто (RunSummary раз в секунду), запись
 * прогона целиком - только той вкладке, что открыта.
 */
export type ScenariosView = {
  /** Обе полки: проектная, потом личная, каждая в своём порядке. */
  scenarios: Scenario[]
  /** Прогоны с диска, свежие первыми (идущие среди них тоже - список живых решает окно). */
  runs: RunSummary[]
  schedules: ScenarioSchedule[]
  /** Файл расписания не прочитался - это не «расписаний нет». */
  schedulesUnread: boolean
  queue: ScenarioQueueState
  queueUnread: boolean
  /** Есть ли куда положить проектный сценарий (папка проекта на месте). */
  canShare: boolean
}

/** Прогоны, идущие сейчас, - сводками, раз в секунду, пока что-то идёт. */
export type ScenariosLive = { projectPath: string; runs: RunSummary[] }

/** Полки, прогоны, часы или очередь проекта поменялись. */
export type ScenariosChanged = { projectPath: string; view: ScenariosView }

/** Запись прогона целиком - по кругу, один прогон за удар сердца. */
export type ScenarioRunChanged = { projectPath: string; run: ScenarioRun }

export type ScenarioSaveOutcome =
  { ok: true; scenario: Scenario } | { ok: false; code: ScenarioCode }

export type ScenarioStartOutcome = { ok: true; runId: string } | { ok: false; code: ScenarioCode }

/** Модель написала сценарий (он не сохранён) или не смогла: текст CLI, короткий. */
export type ScenarioDraftOutcome =
  { ok: true; scenario: Scenario } | { ok: false; error: string; cancelled: boolean }

/** Лог шага - его разговор CLI, прочитанный как обычная лента. found false - записи нет. */
export type StepLogPage = { found: boolean; feed: ConversationFeed | null }

/** Что сделать с очередью. by - на сколько мест сдвинуть запись. */
export type ScenarioQueueAction =
  | { kind: 'remove'; entryId: string }
  | { kind: 'move'; entryId: string; by: number }
  | { kind: 'mode'; entryId: string; afterSuccess: boolean }
  | { kind: 'goOn' }
  | { kind: 'clear' }

/** Отложенный запуск из формы When; scheduleId пусто - новый. */
export type ScenarioHourRequest = {
  scenarioId: string
  scope: string
  scheduleId: string
  at: number
  repeat: string
  weekday: number
  inputs: Record<string, string>
}

export type ScenarioRunControl = 'pause' | 'resume' | 'stop'
