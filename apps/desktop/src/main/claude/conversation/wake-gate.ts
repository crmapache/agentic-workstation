import type { CliMessage } from '../cli/cli-messages'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { claudeOf } from './claude-conversation'
import { isEmptyResult } from './turn-command'

/** init основного хода: у субагентов и их задач он свой, ход разговора он не начинает. */
export const isMainInit = (message: CliMessage): boolean =>
  message.type === 'system' &&
  message.subtype === 'init' &&
  !message['task_id'] &&
  !message['parent_tool_use_id']

/** Придержанный init и сессия, чей это процесс: строки чужого процесса сюда не доходят. */
type HeldWake = { session: unknown; init: CliMessage }

const held = new WeakMap<ConversationRuntime, HeldWake>()

/** Придержанный init этого процесса - снят с учёта; нет или процесс уже другой - null. */
const takeHeld = (runtime: ConversationRuntime): CliMessage | null => {
  const wake = held.get(runtime)

  held.delete(runtime)

  return wake && wake.session === claudeOf(runtime).session ? wake.init : null
}

/**
 * Ход, который CLI начал сам (отчёт фонового агента, будильник, событие наблюдателя), становится
 * ходом только со следующей строкой: его init придерживается. Следом сразу пустой итог
 * (isEmptyResult) - хода не было: CLI проснулся на уведомление, которому нечего нести. Так в
 * режиме Auto: отчёт субагента приходит сообщением (SubagentHandback), а уведомление о той же
 * задаче - вдогонку, и CLI закрывает его ход, не позвав модель (2.1.331,
 * `feed/__fixtures__/agent-handback.ndjson`). Такой подъём вкладку не трогает: метка начала хода
 * гасила бы свет «готово» (ADR 0143), а итог ставил бы в ленту «Worked 0.0s» и звал «готово»
 * второй раз. Ответ - строки, которые разобрать сейчас, по порядку.
 */
export const gateWake = (runtime: ConversationRuntime, message: CliMessage): CliMessage[] => {
  const wake = takeHeld(runtime)
  const pending = wake ? [wake] : []

  if (wake && message.type === 'result' && isEmptyResult(message)) {
    // Остановленный ход кончается тем же пустым итогом - его закрывает разговор, как обычно.
    if (runtime.meta.stopRequestedAt !== null) return [wake, message]

    claudeOf(runtime).freshProcess = false

    return []
  }

  if (isMainInit(message) && !runtime.turnActive) {
    held.set(runtime, { session: claudeOf(runtime).session, init: message })

    return pending
  }

  return [...pending, message]
}

/**
 * Сразу за init хода, который CLI начал сам, пришло не строкой потока: вопрос разрешения или
 * выход процесса. Ход настоящий, и оба должны застать его идущим: при вопросе Stop иначе не
 * остановил бы ход CLI, а выход дал бы отметку о падении посреди хода. Ответ - придержанный
 * init или null.
 */
export const releaseWake = (runtime: ConversationRuntime): CliMessage | null => takeHeld(runtime)
