import type { ClaudeState, ImageAttachment } from '../claude'
import type { ScenarioRun } from '../claude-scenario-runs'
import type {
  StepLogPage,
  ScenariosLive,
  ScenariosView,
  ScenariosChanged,
  ScenarioRunChanged,
  ScenarioRunControl,
  ScenarioHourRequest,
  ScenarioQueueAction,
  ScenarioSaveOutcome,
  ScenarioDraftOutcome,
  ScenarioStartOutcome,
} from '../claude-scenario-view'
import type { Scenario, ScenarioOutcome } from '../claude-scenarios'

/**
 * Часть контракта (contract.ts) про сценарии панели Claude Code: полки, редактор, запуск,
 * очередь, расписание, прогоны и их логи. Отдельным файлом по области; правила те же
 * (.claude/rules/ipc-contract.md). Проект - id открытой вкладки проекта, сценарий - id и
 * полка, прогон - его id.
 */
export type ClaudeScenariosInvokeContract = {
  /** Хаб: обе полки, прогоны с диска, расписание и очередь. */
  'claudeScenarios:list': { request: { projectId: string }; response: ScenariosView }
  /** Идущие прогоны сводками (дальше их приносит событие claudeScenarios:live). */
  'claudeScenarios:live': { request: { projectId: string }; response: ScenariosLive }
  /** Один сценарий целиком; null - его нет ни на одной полке. */
  'claudeScenarios:fetch': {
    request: { projectId: string; id: string; scope: string }
    response: Scenario | null
  }
  /** Записать сценарий на полку; другая полка - файл переносится. */
  'claudeScenarios:save': {
    request: { projectId: string; scenario: unknown; scope: string }
    response: ScenarioSaveOutcome
  }
  'claudeScenarios:delete': {
    request: { projectId: string; id: string; scope: string }
    response: ScenarioOutcome
  }
  'claudeScenarios:duplicate': {
    request: { projectId: string; id: string; scope: string }
    response: ScenarioOutcome
  }
  /** Строку перетащили: перед before (пусто - в конец), на свою или на соседнюю полку. */
  'claudeScenarios:place': {
    request: { projectId: string; id: string; from: string; to: string; before: string }
    response: ScenarioOutcome
  }
  /**
   * Модель пишет сценарий по описанию и НЕ сохраняет: черновик открывается в редакторе.
   * Ответ приходит, когда модель закончит (минуты); отмена - claudeScenarios:cancelDraft.
   */
  'claudeScenarios:draft': {
    request: { projectId: string; draftId: string; description: string; scope: string }
    response: ScenarioDraftOutcome
  }
  'claudeScenarios:cancelDraft': { request: { draftId: string }; response: void }
  /** Запустить сейчас, рядом с тем, что идёт; вкладка прогона открывается сама. */
  'claudeScenarios:start': {
    request: { projectId: string; id: string; scope: string; inputs: Record<string, string> }
    response: ScenarioStartOutcome
  }
  /** Поставить в очередь проекта: после успеха предыдущего или после его конца. */
  'claudeScenarios:enqueue': {
    request: {
      projectId: string
      id: string
      scope: string
      inputs: Record<string, string>
      afterSuccess: boolean
    }
    response: ScenarioOutcome
  }
  'claudeScenarios:queue': {
    request: { projectId: string; action: ScenarioQueueAction }
    response: ScenarioOutcome
  }
  'claudeScenarios:schedule': {
    request: { projectId: string; hour: ScenarioHourRequest }
    response: ScenarioOutcome
  }
  'claudeScenarios:unschedule': {
    request: { projectId: string; scheduleId: string }
    response: ScenarioOutcome
  }
  /** Pause, Resume, Stop идущего прогона. */
  'claudeScenarios:control': {
    request: { projectId: string; runId: string; action: ScenarioRunControl }
    response: void
  }
  /** Подхватить остановленный или упавший прогон с места. */
  'claudeScenarios:carryOn': {
    request: { projectId: string; runId: string }
    response: ScenarioOutcome
  }
  /** Человек ответил на вопрос, на котором стоит прогон. */
  'claudeScenarios:answer': {
    request: { projectId: string; runId: string; allow: boolean; text: string }
    response: void
  }
  /** Слова главному потоку идущего прогона: текст и картинки, tokens - для показа в ленте. */
  'claudeScenarios:tell': {
    request: {
      projectId: string
      runId: string
      text: string
      images: ImageAttachment[]
      tokens?: unknown
    }
    response: ScenarioOutcome
  }
  /** Запись прогона целиком (живого - из памяти, прошлого - с диска); null - её нет. */
  'claudeScenarios:run': {
    request: { projectId: string; runId: string }
    response: ScenarioRun | null
  }
  'claudeScenarios:deleteRun': {
    request: { projectId: string; runId: string }
    response: ScenarioOutcome
  }
  /** Звёздочка человека на прошлом прогоне. */
  'claudeScenarios:starRun': {
    request: { projectId: string; runId: string; starred: boolean }
    response: ScenarioOutcome
  }
  /** Лог шага: его разговор, концом вперёд; earlier - страница выше. */
  'claudeScenarios:log': {
    request: {
      projectId: string
      runId: string
      key: string
      conversationId: string
      earlier: boolean
    }
    response: StepLogPage
  }
  /** Вкладка хаба (runId null) или прогона в полосе проекта; уже стоит - выбрать её. */
  'claudeScenarios:openTab': {
    request: { projectId: string; runId: string | null }
    response: ClaudeState
  }
  /** Разговор головы прогона - обычной вкладкой чата, роль главного потока снята. */
  'claudeScenarios:openChat': {
    request: { projectId: string; runId: string }
    response: ClaudeState
  }
}

export type ClaudeScenariosEventContract = {
  /** Полки, прогоны, часы или очередь проекта поменялись. */
  'claudeScenarios:view': ScenariosChanged
  /** Сводки идущих прогонов, раз в секунду, пока что-то идёт (и раз - когда всё кончилось). */
  'claudeScenarios:live': ScenariosLive
  /** Запись прогона целиком - по кругу, один за удар; окно держит только открытые. */
  'claudeScenarios:run': ScenarioRunChanged
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CLAUDE_SCENARIOS_CHANNELS = {
  'claudeScenarios:list': true,
  'claudeScenarios:live': true,
  'claudeScenarios:fetch': true,
  'claudeScenarios:save': true,
  'claudeScenarios:delete': true,
  'claudeScenarios:duplicate': true,
  'claudeScenarios:place': true,
  'claudeScenarios:draft': true,
  'claudeScenarios:cancelDraft': true,
  'claudeScenarios:start': true,
  'claudeScenarios:enqueue': true,
  'claudeScenarios:queue': true,
  'claudeScenarios:schedule': true,
  'claudeScenarios:unschedule': true,
  'claudeScenarios:control': true,
  'claudeScenarios:carryOn': true,
  'claudeScenarios:answer': true,
  'claudeScenarios:tell': true,
  'claudeScenarios:run': true,
  'claudeScenarios:deleteRun': true,
  'claudeScenarios:starRun': true,
  'claudeScenarios:log': true,
  'claudeScenarios:openTab': true,
  'claudeScenarios:openChat': true,
} satisfies Record<keyof ClaudeScenariosInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const CLAUDE_SCENARIOS_EVENTS = {
  'claudeScenarios:view': true,
  'claudeScenarios:live': true,
  'claudeScenarios:run': true,
} satisfies Record<keyof ClaudeScenariosEventContract, true>
