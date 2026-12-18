import type { TFunction } from 'i18next'

import type { UpdateStatus } from '@shared/updates'
import { RETRYABLE_UPDATE_FAILURES } from '@shared/updates'

import type {
  UpdateNews,
  UpdateView,
  UpdateOffer,
  UpdateActionId,
  UpdateMarkTone,
} from './updates.types'

const action = (t: TFunction, id: UpdateActionId) => ({ id, label: t(`updates.${id}`) })

/**
 * Что человек видит о новой версии - одними словами и кнопками в уведомлении в углу и в
 * Settings → Updates (ADR 0239). Поставить из приложения нельзя - вместо «обновить» «скачать» и
 * причина; после сбоя «повторить» - только там, где повтор может помочь.
 */
export const updateView = (t: TFunction, status: UpdateNews): UpdateView => {
  const { version } = status

  switch (status.kind) {
    case 'available': {
      const { install } = status

      return {
        title: t('updates.availableTitle', { version }),
        description:
          install.mode === 'manual'
            ? t(`updates.manualReason.${install.reason}`)
            : t('updates.availableText'),
        tone: 'neutral',
        actions: [action(t, install.mode === 'manual' ? 'download' : 'install')],
      }
    }
    case 'downloading':
      return {
        title: t('updates.downloadingTitle', { version }),
        description: t('updates.downloadingText', { percent: Math.round(status.progress * 100) }),
        tone: 'neutral',
        progress: status.progress,
        actions: [],
      }
    case 'installing':
      return {
        title: t('updates.installingTitle', { version }),
        description: t('updates.installingText'),
        tone: 'neutral',
        actions: [],
      }
    case 'failed':
      return {
        title: t('updates.failedTitle', { version }),
        description: t(`updates.failureReason.${status.reason}`),
        tone: 'danger',
        actions: [
          ...(RETRYABLE_UPDATE_FAILURES.has(status.reason) ? [action(t, 'retry')] : []),
          action(t, 'download'),
        ],
      }
  }
}

/**
 * Новая версия, которая ждёт решения человека: найдена или не встала. Горит точкой на шестерёнке и
 * у раздела Updates, пока её не поставят, даже когда уведомление в углу закрыто (ADR 0239). Пока
 * качается и ставится - решать нечего.
 */
export const updateOfferOf = (status: UpdateStatus | undefined): UpdateOffer | null =>
  status?.kind === 'available' || status?.kind === 'failed' ? status : null

/** Тон точки: как точка уведомления в углу - оранжевая у новой версии, красная у сбоя. */
export const updateMarkTone = (offer: UpdateOffer): UpdateMarkTone =>
  offer.kind === 'failed' ? 'danger' : 'accent'
