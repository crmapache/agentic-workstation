import { useTranslation } from 'react-i18next'

import type { ScenarioWritingFailure } from '@shared/scenario-view'

import { draftErrorCode } from './AuthorModal/AuthorModal.utils'

/**
 * Почему ИИ не написал сценарий, словами окна: код отказа - своим текстом, слова CLI - как есть,
 * отказ полки - текстом её кода. Один и тот же на плашке и под полем окна по Edit.
 */
export const useWritingFailureText = () => {
  const { t } = useTranslation()

  return (failure: ScenarioWritingFailure): string => {
    if (failure.kind === 'save') {
      return t(`scenarios.codes.${failure.code}`, { defaultValue: t('scenarios.codes.unknown') })
    }

    const code = draftErrorCode(failure.error)

    if (code) return t(`scenarios.author.errors.${code}`)

    return failure.error
      ? t('scenarios.author.failed', { error: failure.error })
      : t('scenarios.author.errors.failed')
  }
}
