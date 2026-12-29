import type { JoinFault, SharingView, ShareRequest } from '../sharing'

/**
 * Часть контракта (contract.ts) про общие аккаунты (ADR 0309). Действие отвечает видом целиком,
 * перемены сами по себе (гость вошёл, хозяин пропал) - событием. Текст ключа есть только в ответе
 * на выпуск. Правила - .claude/rules/ipc-contract.md.
 */
export type SharingInvokeContract = {
  'sharing:get': { request: void; response: SharingView }
  /** Выпустить ключ на аккаунт провайдера; второй раз его не показать. */
  'sharing:share': { request: ShareRequest; response: { key: string; view: SharingView } }
  /** Пауза гасит и идущую работу гостя. */
  'sharing:pause': { request: { id: string; paused: boolean }; response: SharingView }
  'sharing:rename': { request: { id: string; label: string }; response: SharingView }
  'sharing:limit': { request: { id: string; dailyTokens: number | null }; response: SharingView }
  /** Отозвать насовсем: идущий ответ обрывается, вернуть доступ можно только новым ключом. */
  'sharing:revoke': { request: { id: string }; response: SharingView }
  /** Вставить чужой ключ; fault - почему не вышло. */
  'sharing:join': {
    request: { key: string }
    response: { fault: JoinFault | null; view: SharingView }
  }
  'sharing:leave': { request: { id: string }; response: SharingView }
  /** Позвонить хозяину ещё раз: после отказа IDE сама не пробует. */
  'sharing:retry': { request: { id: string }; response: SharingView }
}

export type SharingEventContract = {
  'sharing:state': SharingView
}

export const SHARING_CHANNELS = {
  'sharing:get': true,
  'sharing:share': true,
  'sharing:pause': true,
  'sharing:rename': true,
  'sharing:limit': true,
  'sharing:revoke': true,
  'sharing:join': true,
  'sharing:leave': true,
  'sharing:retry': true,
} satisfies Record<keyof SharingInvokeContract, true>

export const SHARING_EVENTS = {
  'sharing:state': true,
} satisfies Record<keyof SharingEventContract, true>
