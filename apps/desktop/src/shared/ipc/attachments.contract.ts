import type { AttachmentCard, AttachmentGuardState } from '../attachments'

/**
 * Часть контракта (contract.ts) про файлы, которые ИИ прикладывает людям (ADR 0302). Отдельным
 * файлом по области; в InvokeContract и INVOKE_CHANNELS входит целиком (.claude/rules/ipc-contract.md).
 */
export type AttachmentsInvokeContract = {
  'attachments:guard': { request: void; response: AttachmentGuardState }
  /** Включить или снять замок проекта - только человек, у ИИ такого инструмента нет. */
  'attachments:setGuard': {
    request: { projectPath: string; on: boolean }
    response: AttachmentGuardState
  }
  /** Карточка файла полки; копии уже нет - null. */
  'attachments:card': { request: { id: string }; response: AttachmentCard | null }
  /** Человек разрешил файл, который проверяющий не пропустил. */
  'attachments:allow': { request: { id: string }; response: AttachmentCard | null }
  /** Открыть ту самую копию её программой; что может запуститься, - показать в папке. */
  'attachments:open': { request: { id: string }; response: void }
}

export type AttachmentsEventContract = {
  'attachments:guardChanged': AttachmentGuardState
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const ATTACHMENTS_CHANNELS = {
  'attachments:guard': true,
  'attachments:setGuard': true,
  'attachments:card': true,
  'attachments:allow': true,
  'attachments:open': true,
} satisfies Record<keyof AttachmentsInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const ATTACHMENTS_EVENTS = {
  'attachments:guardChanged': true,
} satisfies Record<keyof AttachmentsEventContract, true>
