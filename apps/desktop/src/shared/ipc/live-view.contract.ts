import type { TrackMap } from '@agentic-workstation/live-view/track'
import type { LiveView, LivePicture } from '@agentic-workstation/live-view/view'

import type { LivePictures } from '../live-pictures'
import type { Recording, RecordingsUsage } from '../recordings'

/**
 * Часть контракта (contract.ts) про живую картинку работы ИИ (ADR 0310) и её записи (ADR 0311).
 * Отдельным файлом по области; в InvokeContract и INVOKE_CHANNELS входит целиком.
 */
export type LiveViewInvokeContract = {
  /**
   * Окно смотрит разговор: кадры и подпись идут событиями. Просьба живёт недолго, окно её
   * повторяет: перезагруженное окно не оставляет за собой трансляцию.
   */
  'live:watch': {
    request: { conversationId: string; pictures: LivePictures }
    response: void
  }
  'live:unwatch': { request: { conversationId: string }; response: void }
  /** Записи проекта - карточки в лентах его разговоров. */
  'recordings:list': { request: { projectPath: string }; response: Recording[] }
  /** Карта записи; файла больше нет - null. */
  'recordings:map': { request: { id: string }; response: TrackMap | null }
  /** Кусок файла записи; его нет - null. */
  'recordings:read': {
    request: { id: string; from: number; to: number }
    response: Uint8Array | null
  }
  'recordings:delete': { request: { id: string }; response: void }
  /** Удалить все записи; ответ - сколько осталось. */
  'recordings:clear': { request: void; response: RecordingsUsage }
  'recordings:usage': { request: void; response: RecordingsUsage }
}

export type LiveViewEventContract = {
  /** Что в окошке разговора; null - окошка нет. */
  'live:changed': { conversationId: string; view: LiveView | null }
  'live:picture': { conversationId: string; picture: LivePicture }
  'recordings:changed': { projectPath: string; recordings: Recording[] }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const LIVE_VIEW_CHANNELS = {
  'live:watch': true,
  'live:unwatch': true,
  'recordings:list': true,
  'recordings:map': true,
  'recordings:read': true,
  'recordings:delete': true,
  'recordings:clear': true,
  'recordings:usage': true,
} satisfies Record<keyof LiveViewInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const LIVE_VIEW_EVENTS = {
  'live:changed': true,
  'live:picture': true,
  'recordings:changed': true,
} satisfies Record<keyof LiveViewEventContract, true>
