import type {
  TrackerOp,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '../tracker'

type ProjectRequest = { projectId: string }

/**
 * Часть контракта (contract.ts) про трекер задач (ADR 0101); облако - cloud.contract.ts.
 * Правила - .claude/rules/ipc-contract.md.
 */
export type TrackerInvokeContract = {
  /** Доска открытого проекта; первый взгляд заводит её, если её ещё не было. */
  'tracker:board': { request: ProjectRequest; response: TrackerBoard }
  /** Правка доски; ответ - новая доска или код отказа. */
  'tracker:apply': { request: ProjectRequest & { op: TrackerOp }; response: TrackerOutcome }
  /** Отправить группу или карточку в очередь сценариев. */
  'tracker:send': {
    request: ProjectRequest & TrackerSendRequest
    response: TrackerSendOutcome
  }
}

export type TrackerEventContract = {
  /** Доска проекта поменялась: своя правка, облако, ИИ или очередь сценариев. */
  'tracker:changed': TrackerBoard
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const TRACKER_CHANNELS = {
  'tracker:board': true,
  'tracker:apply': true,
  'tracker:send': true,
} satisfies Record<keyof TrackerInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const TRACKER_EVENTS = {
  'tracker:changed': true,
} satisfies Record<keyof TrackerEventContract, true>
