import { useTranslation } from 'react-i18next'

import type { CommitPushWire } from '@agentic-workstation/remote-protocol/git-wire-types'
import { Notice } from '@agentic-workstation/ui/Notice'

/**
 * Чем кончился Commit and push: ушло; коммит лёг, а push отказал (слова git - ниже); коммита нет -
 * на каком шаге встал. Слова git - как есть, по-английски: это вывод программы.
 */
export const CommitResult = ({ result }: { result: CommitPushWire }) => {
  const { t } = useTranslation()

  if (result.outcome === 'pushed') {
    return (
      <Notice tone="success" label={t('changes.result.pushed')} detail={result.details}>
        {result.message}
      </Notice>
    )
  }

  if (result.outcome === 'committed') {
    return (
      <Notice tone="warning" label={t('changes.result.committed')} detail={result.details}>
        {result.message}
      </Notice>
    )
  }

  return (
    <Notice tone="danger" label={t('changes.result.failed')} detail={result.details}>
      {t(`changes.stages.${result.stage}`, { defaultValue: result.stage })}
    </Notice>
  )
}
