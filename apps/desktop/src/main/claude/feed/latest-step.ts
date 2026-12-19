import { COMPUTER_SERVER_NAME } from '@shared/computer'
import type { FeedPatch } from '@shared/conversation-feed'
import { WALKTHROUGH_SERVER_NAME } from '@shared/walkthrough'

/** Что модель начала делать: на экране человека или мимо него, и когда начала. */
export type LatestStep = { isOnScreen: boolean; startedAt: number }

/** Серверы, которые работают на экране человека: Computer Use и показ поверх него. */
const SCREEN_SERVERS: ReadonlySet<string> = new Set([COMPUTER_SERVER_NAME, WALKTHROUGH_SERVER_NAME])

/**
 * Последний вызов, который модель разговора начала в этой заплатке ленты (ADR 0253): по нему
 * Computer Use узнаёт, нужен ли ей ещё экран, - у Claude Code с первых слов вызова, пока она его
 * пишет. Списки задач и поиск инструментов - не шаг (todo): после них модель возвращается к делу.
 * Шаги субагента не в счёт: его вызов уже идёт. Шага нет - null.
 */
export const latestStep = (patch: FeedPatch): LatestStep | null => {
  for (const item of [...patch.upserts].reverse()) {
    if (item.kind !== 'tool' || item.parentToolUseId || item.status !== 'running') continue
    if (item.action.kind === 'todo') continue

    return {
      isOnScreen: item.action.kind === 'mcp' && SCREEN_SERVERS.has(item.action.server),
      startedAt: item.startedAt,
    }
  }

  return null
}
