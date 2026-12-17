import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import { count, fields } from '../Feed.utils'
import { isDrafting, isAgentCall, isAgentHeadWriting } from '../../AgentRun/AgentRun.utils'

/**
 * Строка вызова, который модель ещё пишет (ADR 0225, 0226), как в окне IDE: имя дышит; пока цели
 * нет - подпись на её месте (у агента - «пишется задание», у остальных - «пишется вызов»); у записи
 * файла и правки - сколько строк уже написано. summary - цель строки, как её дал toolSummary.
 */
export const callWriting = (
  item: FeedItemWire,
  summary: string,
): { writing: boolean; note: 'task' | 'call' | null; lines: number } => {
  if (!isDrafting(item)) return { writing: false, note: null, lines: 0 }

  const agent = isAgentCall(item)
  const note = agent ? (isAgentHeadWriting(item) ? 'task' : null) : summary ? null : 'call'

  return { writing: true, note, lines: count(fields(item, 'drafting') ?? {}, 'lines') }
}
