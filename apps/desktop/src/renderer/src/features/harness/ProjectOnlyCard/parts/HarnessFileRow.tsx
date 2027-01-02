import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { HARNESS_FILE } from '@shared/project-harness'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../ProjectOnlyCard.module.scss'
import type { HarnessFileRowProps } from '../ProjectOnlyCard.types'

/** HARNESS.md проекта: где описан его харнес. Открывается в редакторе IDE, только там его и правят. */
export const HarnessFileRow = ({ onOpen }: HarnessFileRowProps) => {
  const { t } = useTranslation()

  return (
    <section className={styles.block}>
      <div className={styles.row}>
        <span className={styles.name}>{HARNESS_FILE}</span>
        <span className={styles.actions}>
          <Button size="sm" variant="ghost" icon={FileText} onClick={onOpen}>
            {t('harness.only.openFile')}
          </Button>
        </span>
      </div>
    </section>
  )
}
