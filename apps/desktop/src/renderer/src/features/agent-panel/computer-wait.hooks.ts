import { COMPUTER_SERVER_NAME } from '@shared/computer'
import type { ComputerWait } from '@shared/computer'
import type { ToolFeedItem } from '@shared/conversation-feed'

import { useComputerWait } from '../../state/computer-wait.queries'

/**
 * Чего ждёт этот вызов от человека за компьютером (ADR 0322): компьютер держит один разговор за раз,
 * и ждать может только его идущий вызов. Имя сервера в Codex бывает с хвостом («computer-ide»).
 */
export const useToolWait = (
  tool: Pick<ToolFeedItem, 'status' | 'action'> | undefined,
): ComputerWait | null => {
  const wait = useComputerWait()

  if (tool?.status !== 'running' || tool.action.kind !== 'mcp') return null

  return tool.action.server.startsWith(COMPUTER_SERVER_NAME) ? wait : null
}
