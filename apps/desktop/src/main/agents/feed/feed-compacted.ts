import type { FeedPatch } from '@shared/conversation-feed'

/**
 * Сжал ли провайдер историю разговора - по заплатке ленты, одной на всех провайдеров: карточка
 * сжатия, которое кончилось. После него модель не видит прошлых ответов инструментов (ADR 0301).
 */
export const hasCompacted = ({ upserts }: Pick<FeedPatch, 'upserts'>): boolean =>
  upserts.some((item) => item.kind === 'compact' && !item.pending)
