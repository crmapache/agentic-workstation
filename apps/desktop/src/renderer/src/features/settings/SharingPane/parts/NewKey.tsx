import { Copy, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'

import styles from '../SharingPane.module.scss'
import type { NewKeyProps } from '../SharingPane.types'
import { useCopy } from '../../../../lib/clipboard.hooks'

/** Только что выпущенный ключ. Второй раз IDE его не покажет: у неё остаётся только секрет. */
export const NewKey = ({ value, label, onDone }: NewKeyProps) => {
  const { t } = useTranslation()
  const { isCopied, copy } = useCopy()

  return (
    <Card title={t('sharing.newKey.title', { name: label })}>
      <div className={styles.newKey}>
        <p className={styles.quiet}>{t('sharing.newKey.text')}</p>
        <p className={styles.key}>{value}</p>
        <div className={styles.controls}>
          <Button variant="ghost" onClick={onDone}>
            {t('sharing.newKey.done')}
          </Button>
          <Button variant="primary" icon={isCopied ? Check : Copy} onClick={() => copy(value)}>
            {t('sharing.newKey.copy')}
          </Button>
        </div>
      </div>
    </Card>
  )
}
