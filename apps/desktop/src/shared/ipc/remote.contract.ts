import type { RemoteView } from '../remote'

/**
 * Часть контракта (contract.ts) про удалённый доступ с телефона: экран Remote access
 * бокового меню и «◉ N» в ряду вкладок. Отдельным файлом по области: общий контракт
 * перерос лимит строк. В контракт и списки каналов входит целиком, правила те же
 * (.claude/rules/ipc-contract.md).
 */
export type RemoteInvokeContract = {
  'remote:getState': { request: void; response: RemoteView }
  /** Пустить IDE наружу или закрыть; выключено по умолчанию. */
  'remote:setEnabled': { request: { enabled: boolean }; response: RemoteView }
  /** Свой релей; пусто - публичный. ok false - адрес не wss:// (кроме localhost), не принят. */
  'remote:setRelay': { request: { url: string }; response: { ok: boolean; view: RemoteView } }
  /** Показать код пары: одноразовый, на три минуты. */
  'remote:startPairing': { request: void; response: RemoteView }
  /** Убрать код и забыть ждущее устройство: и «Stop offering», и «Refuse». */
  'remote:cancelPairing': { request: void; response: RemoteView }
  /** Пустить устройство, доказавшее, что видело код (отпечатки сверены глазами). */
  'remote:approvePairing': { request: void; response: RemoteView }
  /** Отпустить устройство: его кадры перестают открываться сразу, даже выключенного. */
  'remote:revoke': { request: { deviceId: string }; response: RemoteView }
}

export type RemoteEventContract = {
  /** Связь, пара, устройства, смотрящие - вид экрана целиком. */
  'remote:state': RemoteView
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const REMOTE_CHANNELS = {
  'remote:getState': true,
  'remote:setEnabled': true,
  'remote:setRelay': true,
  'remote:startPairing': true,
  'remote:cancelPairing': true,
  'remote:approvePairing': true,
  'remote:revoke': true,
} satisfies Record<keyof RemoteInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const REMOTE_EVENTS = {
  'remote:state': true,
} satisfies Record<keyof RemoteEventContract, true>
