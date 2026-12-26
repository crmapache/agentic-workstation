import type { ServiceAi } from '@shared/service-ai'

/**
 * Модель служебной работы, где нужно суждение или текст для человека (карточки харнесса - ADR 0185,
 * уборка уведомлений - ADR 0290): выбранная в Settings → AI, а у Claude Code без выбора - Sonnet.
 * Haiku, умолчание проверок, пишет заметно суше и путает, что уже решилось.
 */
export const judgingModel = ({ provider, model }: ServiceAi): string =>
  model || (provider === 'claude' ? 'sonnet' : '')
