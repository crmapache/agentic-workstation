import { useTranslation } from 'react-i18next'

import { queueWhy } from '../scenarios-forms.utils'

/**
 * Почему очередь встала - словами. Чем кончился прогон и почему запись не завелась едут одним
 * полем именами: у главного процесса своих слов нет, они в двух словарях окна. Имя, которого нет
 * ни в одном, - «неизвестно, чем кончилось»: так выглядит прогон убитой посреди ночи IDE.
 */
export const useQueueWhyWords = () => {
  const { t } = useTranslation()

  return (why: string): string => {
    const known = queueWhy(why)

    if (known.kind === 'state') return t(`claudeCode.scenarios.states.${known.state}`)
    if (known.kind === 'code') return t(`claudeCode.scenarios.outcomes.${known.code}`)

    return t('claudeCode.scenarios.queue.whyUnknown')
  }
}
