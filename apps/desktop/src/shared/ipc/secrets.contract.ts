import type {
  SecretUse,
  SecretDraft,
  SecretsView,
  SecretTarget,
  SecretsOutcome,
  SecretCopyOutcome,
  SecretFolderDraft,
  SecretRevealOutcome,
} from '../secrets'

type ProjectRequest = { projectId: string }

type EntryRequest = ProjectRequest & { id: string }

/**
 * Часть контракта (contract.ts) про хранилище секретов (ADR 0168). Окно получает записи без
 * секретных значений; открыть или скопировать значение - отдельный запрос по нажатию человека,
 * копирует сам главный процесс. Правила - .claude/rules/ipc-contract.md.
 */
export type SecretsInvokeContract = {
  /** Записи открытого проекта и общие (Home). */
  'secrets:view': { request: ProjectRequest; response: SecretsView }
  /** Новая запись или правка; ответ - новый вид и id записи или код отказа. */
  'secrets:save': { request: ProjectRequest & { draft: SecretDraft }; response: SecretsOutcome }
  'secrets:delete': { request: EntryRequest; response: SecretsOutcome }
  /** Поставить запись перед beforeId в своей папке или разделе; null - в конец. */
  'secrets:move': {
    request: EntryRequest & { beforeId: string | null }
    response: SecretsOutcome
  }
  /** Поставить или снять звезду. */
  'secrets:setFavorite': {
    request: EntryRequest & { favorite: boolean }
    response: SecretsOutcome
  }
  /** Новая папка или новое имя; ответ - новый вид и id папки или код отказа. */
  'secrets:saveFolder': {
    request: ProjectRequest & { folder: SecretFolderDraft }
    response: SecretsOutcome
  }
  /** Удалить папку: её записи остаются в том же разделе без папки. */
  'secrets:deleteFolder': { request: EntryRequest; response: SecretsOutcome }
  /** Открыть значение («глаз»): только по нажатию человека. */
  'secrets:reveal': {
    request: EntryRequest & { target: SecretTarget }
    response: SecretRevealOutcome
  }
  /** Скопировать значение в буфер с пометкой «скрытое»; через 30 с буфер очистится. */
  'secrets:copy': { request: EntryRequest & { target: SecretTarget }; response: SecretCopyOutcome }
  /** Кто и куда подставлял запись на этом компьютере, новые первыми. */
  'secrets:uses': { request: EntryRequest; response: SecretUse[] }
}

export type SecretsEventContract = {
  /** Записи поменялись (правка, облако, ИИ завёл новую) - вид каждого открытого проекта. */
  'secrets:changed': SecretsView
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const SECRETS_CHANNELS = {
  'secrets:view': true,
  'secrets:save': true,
  'secrets:delete': true,
  'secrets:move': true,
  'secrets:setFavorite': true,
  'secrets:saveFolder': true,
  'secrets:deleteFolder': true,
  'secrets:reveal': true,
  'secrets:copy': true,
  'secrets:uses': true,
} satisfies Record<keyof SecretsInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const SECRETS_EVENTS = {
  'secrets:changed': true,
} satisfies Record<keyof SecretsEventContract, true>
