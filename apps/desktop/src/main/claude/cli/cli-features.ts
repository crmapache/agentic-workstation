/** Возможности конкретной версии CLI, которые меняют аргументы запуска. */
export type CliFeatures = {
  /**
   * Режим «спрашивать» называется `manual`. В старых версиях он звался `default`; новые
   * `default` ещё понимают, но в справке его уже нет.
   */
  manualMode: boolean
  /**
   * Есть `--allow-dangerously-skip-permissions`: без него CLI не примет переход в
   * bypassPermissions посреди разговора (после одобрения плана, из меню режима).
   */
  allowSkipPermissions: boolean
  /** Есть `--safe-mode`: служебный процесс без хуков, плагинов и MCP человека. */
  safeMode: boolean
  /** Есть `--autocompact`: окно контекста можно задать на запуск (с 2.1.221, ADR 0267). */
  autoCompactWindow: boolean
}

/** Разбор `claude --help`. Пустая справка (CLI не ответил) - самые осторожные значения. */
export const parseCliFeatures = (help: string): CliFeatures => ({
  manualMode: /"manual"/.test(help),
  allowSkipPermissions: help.includes('--allow-dangerously-skip-permissions'),
  safeMode: help.includes('--safe-mode'),
  autoCompactWindow: help.includes('--autocompact'),
})
