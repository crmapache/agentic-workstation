import type { AcpBackgroundReport } from './feed/acp-feed-options'
import type { AcpToolCall, AcpStopReason, AcpSessionUpdate } from './protocol/acp-types'

/**
 * Что агент сделал сам, мимо ACP (ADR 0137). Kimi 2.7 по ACP шлёт только ход, начатый клиентом, а
 * свои ходы (отчёт фоновой задачи, цель, сообщение из своей очереди) ведёт молча - их драйвер
 * читает из журнала агента. turnStarted - агент начал свой ход: с отчётом фоновой задачи или ради
 * сообщения человека, которое ждало у него в очереди (person); update - обновление ленты этого
 * хода в виде ACP; steered - в идущий ход агент вложил ждавшее сообщение (person - человека, а не
 * отчёт); turnEnded - ход кончился; background - какие фоновые задачи агента идут сейчас.
 */
export type AcpOwnEvent =
  | { kind: 'turnStarted'; report: AcpBackgroundReport | null; person: boolean }
  | { kind: 'update'; update: AcpSessionUpdate }
  | { kind: 'steered'; person: boolean }
  | { kind: 'turnEnded'; stopReason: AcpStopReason; error: string }
  | { kind: 'background'; tasks: AcpBackgroundTask[] }

/** Фоновая задача агента: id и вид - команда (`process`), субагент (`agent`) или другой. */
export type AcpBackgroundTask = { id: string; kind: string }

/**
 * Слежение за журналом сессии агента. Пока клиент ждёт ответа на свой ход, события копятся: ход
 * клиента в ленте закрывает его ответ, и свой ход агента встаёт после него, а не внутрь.
 */
export type AcpFollower = {
  /** Журнал найден и место, с которого следить, выбрано. */
  readonly ready: Promise<void>
  /** Клиент отправил ход: ход с его словами ACP пришлёт сам, журнал его только отмечает. */
  prompting: () => void
  /**
   * Ответ на ход пришёл: журнал дочитан до конца. true - ход клиента так и не начался, а агент
   * занят своим ходом: сообщение встало к нему в очередь, и ACP ответил «готово» сразу.
   */
  prompted: () => Promise<boolean>
  /** Отдать события, накопленные за ход клиента. */
  release: () => void
  /**
   * Вызов, о котором агент спрашивает разрешения (id - как в вопросе ACP), по его журналу: вопрос
   * ACP у Kimi не несёт входа, а в свой ход агента вызов до ответа и не приходит. null - журнал
   * о таком вопросе не знает.
   */
  approval: (toolCallId: string) => Promise<AcpToolCall | null>
  stop: () => void
}

/** С какого места журнала следить: с начала (новая сессия) или с конца (продолжение старой). */
export type AcpFollowFrom = 'start' | 'end'
