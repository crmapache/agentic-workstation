import type { FeedItem, CompactFeedItem } from '@shared/conversation-feed'

/**
 * Сжатие разговора ACP карточкой CONTEXT: пока идёт - «сжимается», по концу - сколько шло. known -
 * карточка этого сжатия, если уже стоит в ленте (по ней - начало), at - сейчас (мс). Цифр токенов
 * и того, руками ли оно, ACP не говорит.
 */
export const compactItem = (
  id: string,
  known: FeedItem | undefined,
  status: string,
  at: number,
): CompactFeedItem => {
  const startedAt = known?.kind === 'compact' ? known.startedAt : at
  const done = status === 'completed'

  return {
    kind: 'compact',
    id,
    parentToolUseId: null,
    pending: !done,
    startedAt,
    trigger: 'manual',
    preTokens: 0,
    postTokens: 0,
    durationMs: done ? at - startedAt : 0,
  }
}
