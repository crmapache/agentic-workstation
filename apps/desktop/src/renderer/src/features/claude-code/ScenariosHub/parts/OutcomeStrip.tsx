import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'

import styles from '../ScenariosHub.module.scss'
import type { OutcomeStripProps } from '../ScenariosHub.types'
import { useScenariosStore } from '../../scenarios.store'

/**
 * Отказ главного процесса - плашкой под полосами, не уезжающей с прокруткой: сказанное «не
 * записалось» должно быть видно, где бы человек ни стоял в списке. Снимает её он сам.
 */
export const OutcomeStrip = ({ project, code }: OutcomeStripProps) => {
  const { t } = useTranslation()
  const updateHub = useScenariosStore((store) => store.updateHub)

  if (!code) return null

  const handleDismiss = () => updateHub(project.rootPath, () => ({ outcome: null }))

  return (
    <div role="alert" className={styles.outcome}>
      <span className={styles.outcomeText}>{t(`claudeCode.scenarios.outcomes.${code}`)}</span>
      <Button variant="ghost" size="sm" onClick={handleDismiss}>
        {t('claudeCode.scenarios.outcomes.dismiss')}
      </Button>
    </div>
  )
}
