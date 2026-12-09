import { useTranslation } from 'react-i18next'

import type { CapsuleView } from '@shared/computer'

import { callStateText } from '../../../state/voice.utils'

/**
 * Строка капсулы словами: вопрос хранилища (ADR 0173) - что ИИ хочет подставить; ждёт человека -
 * чего ждёт (ADR 0159), главнее всего: ради этого человек и должен посмотреть на капсулу; на паузе - пауза; слова ИИ о шаге или его фраза - как есть; шаг
 * без слов - действие словами окна; сказать нечего - что делает звонок (ADR 0150), а без звонка -
 * состояние («Thinking…»). Капсулы нет - пусто.
 */
export const useCapsuleLine = (view: CapsuleView | null): string => {
  const { t } = useTranslation()

  if (!view) return ''

  const { state, activity, ask, call, secret } = view

  if (secret) return t('computer.capsule.secret.line', { text: secret.text })

  if (ask) {
    if (ask.kind === 'plan') return t('computer.capsule.ask.plan')

    return ask.text
      ? t(`computer.capsule.ask.${ask.kind}`, { text: ask.text })
      : t('computer.capsule.ask.waiting')
  }

  if (state === 'paused') return t('computer.capsule.paused')

  if (!activity) {
    return call
      ? callStateText(t, { state: call.state, tool: null })
      : t(`computer.capsule.${state}`)
  }

  return activity.kind === 'action'
    ? t(`computer.capsule.actions.${activity.action}`, { detail: activity.detail })
    : activity.text
}
