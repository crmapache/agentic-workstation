import type { ProjectFavorites } from '../favorites'

/**
 * Часть контракта (contract.ts) про избранное проекта - вид Favorites левой панели (ADR 0266).
 * Отдельным файлом по области; в InvokeContract и INVOKE_CHANNELS входит целиком
 * (.claude/rules/ipc-contract.md).
 */
export type FavoritesInvokeContract = {
  'favorites:get': { request: { projectId: string }; response: ProjectFavorites }
  /** Отметить набор (favorite) или снять отметку; ответ - избранное, каким оно стало. */
  'favorites:set': {
    request: { projectId: string; paths: string[]; favorite: boolean }
    response: ProjectFavorites
  }
}

export type FavoritesEventContract = {
  /** Отмеченное переехало на диске, и список уехал следом. */
  'favorites:changed': { projectId: string; favorites: ProjectFavorites }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const FAVORITES_CHANNELS = {
  'favorites:get': true,
  'favorites:set': true,
} satisfies Record<keyof FavoritesInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const FAVORITES_EVENTS = {
  'favorites:changed': true,
} satisfies Record<keyof FavoritesEventContract, true>
