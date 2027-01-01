import type { HarnessRefusalCode } from '@shared/project-harness'

/** Причина словами - сбою прогона и служебному вопросу; панель говорит её по коду. */
const WORDS: Record<HarnessRefusalCode, string> = {
  store: 'The IDE could not read which projects work only with their own harness.',
  settings: 'The settings that keep your personal setup out could not be written.',
  journal: 'Your personal setup could not be removed from the history of this conversation.',
  mcp: 'The MCP servers for this project could not be read or prepared.',
  leak: 'The provider still sees your personal setup.',
  'codex-sign-in': 'This Codex sign-in does not work without your personal Codex folder.',
  'shared-account': 'A shared account does not work in this project.',
  provider: 'This provider does not work in a project that uses only its own harness.',
}

/**
 * Запуск в проекте «только проектный харнес» не состоялся (ADR 0319). Ловить её, чтобы поднять
 * процесс с полным уровнем, нельзя: в этом и смысл настройки.
 */
export class HarnessRefusal extends Error {
  constructor(
    readonly code: HarnessRefusalCode,
    readonly detail = '',
  ) {
    super([WORDS[code], detail].filter(Boolean).join(' '))
    this.name = 'HarnessRefusal'
  }
}

/** Сделать или отказать этой причиной: подробность - словами самого сбоя. */
export const orRefuse = async <T>(code: HarnessRefusalCode, work: () => Promise<T>): Promise<T> => {
  try {
    return await work()
  } catch (error) {
    if (error instanceof HarnessRefusal) throw error

    throw new HarnessRefusal(code, error instanceof Error ? error.message : String(error))
  }
}
