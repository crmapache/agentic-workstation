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
}

export type HarnessEventContract = {
  /** Харнесс поменялся на диске, пришли карточки Sync или он кончился. */
  'harness:changed': HarnessState
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const HARNESS_CHANNELS = {
  'harness:state': true,
  'harness:watch': true,
  'harness:sync': true,
  'harness:cancel': true,
  'harness:setLanguage': true,
} satisfies Record<keyof HarnessInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const HARNESS_EVENTS = {
  'harness:changed': true,
} satisfies Record<keyof HarnessEventContract, true>
