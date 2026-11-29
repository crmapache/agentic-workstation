import type { AcpFollower } from '../acp-follow'
import type { AcpToolView } from '../feed/acp-feed-options'
import type { AcpToolCall, AcpPermissionRequest } from '../protocol/acp-types'

/**
 * Вопрос - про план: у Kimi это `ExitPlanMode` с вариантами `plan_*` - `plan_approve` или
 * подходы `plan_opt_N` на выбор, `plan_revise`, `plan_reject_and_exit`.
 */
export const isPlanRequest = (request: AcpPermissionRequest): boolean =>
  request.toolCall.title === 'ExitPlanMode' ||
  request.options.some((option) => option.optionId.startsWith('plan_'))

/** У вызова есть вход: агент уже сказал, что именно он делает. */
export const hasInput = (view: AcpToolView | null): boolean =>
  view !== null && Object.keys(view.input).length > 0

/**
 * Что именно агент просит разрешить, когда ни вопрос, ни поток этого не сказали, - из журнала
 * агента (у Kimi вопрос несёт только имя инструмента, а в свой ход агента вызов приходит лишь
 * после ответа). Вход уже есть, журнала нет или он о вопросе не знает - null, и карточка вопроса
 * строится из того, что есть.
 */
export const journalApproval = async (
  follower: AcpFollower | null | undefined,
  request: AcpPermissionRequest,
  view: AcpToolView | null,
): Promise<AcpToolCall | null> => {
  // План несёт свой текст в самом вопросе - журнал ему не нужен.
  if (hasInput(view) || !follower || isPlanRequest(request)) return null

  const { toolCallId } = request.toolCall
  const call = await follower.approval(toolCallId).catch(() => null)

  return call && { ...call, toolCallId }
}
