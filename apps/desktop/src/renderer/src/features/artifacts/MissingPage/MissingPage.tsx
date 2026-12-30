import { CloudDownload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import styles from './MissingPage.module.scss'

/** Байты страницы или холста ещё на другом компьютере: на месте фрейма - чего ждать. */
export const MissingPage = () => {
  const { t } = useTranslation()

  return (
    <div className={styles.missing}>
      <EmptyState
        icon={CloudDownload}
        title={t('artifacts.missing.title')}
        description={t('artifacts.missing.text')}
      />
    </div>
  )
}
