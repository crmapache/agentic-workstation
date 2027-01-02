import { useTranslation } from 'react-i18next'

import type { CapsuleView, CapsulePermit } from '@shared/computer'

import { callStateText } from '../../../state/voice.utils'

/**
 * Просьба об экране словами (ADR 0322): зачем он ИИ. Сжатой капсуле и просьбе без слов хватает
 * самой просьбы.
 */
const usePermitLine = (permit: CapsulePermit | null | undefined): string => {
  const { t } = useTranslation()

  return permit?.step.kind === 'intent' && !permit.isCompact
    ? t('computer.capsule.permit.line', { text: permit.step.text })
    : t('computer.capsule.permit.short')
}

/**
 * Строка капсулы словами: просьба об экране (ADR 0322) - зачем он; вопрос хранилища (ADR 0173) - что ИИ хочет подставить; ждёт человека -
 * чего ждёт (ADR 0159), главнее всего: ради этого человек и должен посмотреть на капсулу; на паузе - пауза; слова ИИ о шаге или его фраза - как есть; шаг
 * без слов - действие словами окна; сказать нечего - что делает звонок (ADR 0150), а без звонка -
 * состояние («Thinking…»). Капсулы нет - пусто.
 */
export const useCapsuleLine = (view: CapsuleView | null): string => {
  const { t } = useTranslation()
  const permitLine = usePermitLine(view?.permit)

  if (!view) return ''

  const { state, activity, ask, call, secret, permit } = view

  if (permit) return permitLine

  if (secret) return t('computer.capsule.secret.line', { text: secret.text })

  if (ask) {
    if (ask.kind === 'plan') return t('computer.capsule.ask.plan')

    return ask.text
      ? t(`computer.capsule.ask.${ask.kind}`, { text: ask.text })
      : t('computer.capsule.ask.waiting')
  }

  if (state === 'paused') return t('computer.capsule.paused')
  if (state === 'held') return t('computer.capsule.held')

  if (!activity) {
    return call
      ? callStateText(t, { state: call.state, tool: null })
      : t(`computer.capsule.${state}`)
  }

  return activity.kind === 'action'
    ? t(`computer.capsule.actions.${activity.action}`, { detail: activity.detail })
    : activity.text
}
