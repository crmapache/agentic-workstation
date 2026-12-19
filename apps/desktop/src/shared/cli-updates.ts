import type { ProviderId } from './providers'

/**
 * Обновление CLI провайдера (ADR 0251). available - вышла версия новее стоящей; updating - идёт
 * собственный установщик CLI; done - новая встала; failed - установщик не справился.
 */
export type CliUpdatePhase = 'available' | 'updating' | 'done' | 'failed'

/**
 * Что показать о CLI одного провайдера: плашка внизу бокового меню его панели и точка на кнопке
 * меню. Нет записи - показывать нечего (версия последняя, CLI нет, проверка не ответила).
 */
export type CliUpdate = {
  provider: ProviderId
  /** Версия, что стоит сейчас (после done - новая). */
  installed: string
  /** Последняя версия у источника, из которого ставит сам CLI. */
  latest: string
  phase: CliUpdatePhase
  /**
   * Пока идёт - последняя строка вывода установщика; у сбоя - его последняя строка или причина
   * словами главного процесса (`CLI_UPDATE_FAILURES`), у остальных - пусто.
   */
  line: string
  /** Команда обновления, какой её набрать в терминале («Run in terminal» у сбоя). */
  command: string
}

/** Обновления по провайдеру; только те, о которых есть что сказать. */
export type CliUpdates = Partial<Record<ProviderId, CliUpdate>>

/**
 * Причины сбоя, которые главный процесс называет кодом, а окно - словами (установщик ничего не
 * написал): кончился, а версия прежняя; не запустился (или нет brew); CLI пропал; завис и погашен.
 */
export const CLI_UPDATE_FAILURES = ['unchanged', 'spawn', 'missing', 'timeout'] as const

export type CliUpdateFailure = (typeof CLI_UPDATE_FAILURES)[number]

/** Код причины в строке сбоя: `code:unchanged`; остальное - слова установщика как есть. */
export const FAILURE_PREFIX = 'code:'

/** Код причины из строки сбоя или null - это слова установщика. */
export const failureCodeOf = (line: string): CliUpdateFailure | null => {
  const code = line.startsWith(FAILURE_PREFIX) ? line.slice(FAILURE_PREFIX.length) : ''

  return CLI_UPDATE_FAILURES.find((one) => one === code) ?? null
}
