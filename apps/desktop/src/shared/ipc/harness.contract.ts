import type { HarnessState, HarnessLanguage } from '../harness'

/**
 * Часть контракта (contract.ts) про вид Harness (ADR 0185): харнесс провайдеров проекта и Sync
 * карточек. projectPath null - проектов нет, видны только общие уровни. Правила -
 * .claude/rules/ipc-contract.md.
 */
export type HarnessInvokeContract = {
  /** Харнесс проекта со свежим сканом и карточками из кэша. */
  'harness:state': { request: { projectPath: string | null }; response: HarnessState }
  /**
   * Вид открыт на проекте (слежение за папками харнесса) или закрыт (watching false): пока вид
   * закрыт, IDE за ними не следит.
   */
  'harness:watch': { request: { projectPath: string | null; watching: boolean }; response: void }
  /** Описать у ИИ новое и изменённое; ход - событием harness:changed. */
  'harness:sync': { request: { projectPath: string | null }; response: HarnessState }
  /** Остановить Sync: готовые карточки остаются. */
  'harness:cancel': { request: { projectPath: string | null }; response: HarnessState }
  'harness:setLanguage': {
    request: { projectPath: string | null; language: HarnessLanguage }
    response: HarnessState
  }
  /**
   * «Только проектный харнес» (ADR 0319). Эти три канала зовёт только окно: у ИИ инструмента нет, и
   * телефону их мост не отдаёт.
   */
  'harness:setProjectOnly': {
    request: { projectPath: string; isOn: boolean }
    response: HarnessState
  }
  /** Подтвердить HARNESS.md в том виде, что на экране: hash - его отпечаток. */
  'harness:approveFile': { request: { projectPath: string; hash: string }; response: HarnessState }
  /** Одобрить показанные хуки Codex проекта по их отпечаткам. */
  'harness:approveHooks': {
    request: { projectPath: string; hashes: string[] }
    response: HarnessState
  }
  /** Отрезан ли в проекте личный слой - панелям и выбору провайдера. */
  'harness:isProjectOnly': { request: { projectPath: string }; response: boolean }
}

export type HarnessEventContract = {
  /** Харнесс поменялся на диске, пришли карточки Sync или он кончился. */
  'harness:changed': HarnessState
  /** Настройку «только проектный харнес» поменяли: спросить о своих проектах заново. */
  'harness:projectOnlyChanged': null
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const HARNESS_CHANNELS = {
  'harness:state': true,
  'harness:watch': true,
  'harness:sync': true,
  'harness:cancel': true,
  'harness:setLanguage': true,
  'harness:setProjectOnly': true,
  'harness:approveFile': true,
  'harness:approveHooks': true,
  'harness:isProjectOnly': true,
} satisfies Record<keyof HarnessInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const HARNESS_EVENTS = {
  'harness:changed': true,
  'harness:projectOnlyChanged': true,
} satisfies Record<keyof HarnessEventContract, true>
