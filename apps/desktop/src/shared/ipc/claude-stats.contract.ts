import type { StatsView, StatsImageOutcome } from '../claude-stats'

/**
 * Часть контракта (contract.ts) про статистику и ачивки панели Claude Code: книга машины,
 * рука на клавиатуре в панели, картинка вкладки. Отдельным файлом по области: общий
 * контракт перерос лимит строк. В InvokeContract, EventContract и списки каналов она
 * входит целиком, правила те же (.claude/rules/ipc-contract.md).
 */
export type ClaudeStatsInvokeContract = {
  /**
   * Вкладка Statistics: дни машины, минуты проектов, токены, ачивки. projectId - проект, из
   * которого смотрят (его строка выделена); null - без проекта.
   */
  'claudeStats:get': { request: { projectId: string | null }; response: StatsView }
  /**
   * Рука на клавиатуре или колесе в панели - время в панели, которого главный процесс сам
   * не видит. Окно шлёт не чаще раза в полминуты: книга считает по минутам.
   */
  'claudeStats:activity': {
    request: { projectId: string; conversationId: string | null }
    response: void
  }
  /** Сохранить картинку вкладки (PNG, base64) в Загрузки. */
  'claudeStats:saveImage': { request: { name: string; data: string }; response: StatsImageOutcome }
  /** Показать последнюю сохранённую картинку в Finder. */
  'claudeStats:revealImage': { request: void; response: void }
  /** Сказали спасибо: way - github (звезда) или share (фраза для друзей скопирована). */
  'claudeStats:noteThanks': { request: { projectId: string; way: string }; response: void }
}

export type ClaudeStatsEventContract = {
  /**
   * Книга изменилась (с паузой, не чаще раза в несколько секунд). Номер ревизии, а не сами
   * цифры: книга за год - сотни килобайт, а смотрят её редко; окно перечитывает, только
   * если вкладка или строка меню на экране.
   */
  'claudeStats:changed': number
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CLAUDE_STATS_CHANNELS = {
  'claudeStats:get': true,
  'claudeStats:activity': true,
  'claudeStats:saveImage': true,
  'claudeStats:revealImage': true,
  'claudeStats:noteThanks': true,
} satisfies Record<keyof ClaudeStatsInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const CLAUDE_STATS_EVENTS = {
  'claudeStats:changed': true,
} satisfies Record<keyof ClaudeStatsEventContract, true>
