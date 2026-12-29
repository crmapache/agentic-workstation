import { useTranslation } from 'react-i18next'

import { Fold } from '@agentic-workstation/ui/Fold'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Свёрнутый текст (Fold): длинный стоит первыми шестью строками с кнопкой под ним, короткий - как
 * есть, без кнопки; touch - тремя строками и с кнопкой под палец; lines - сколько строк видно.
 */
export const FoldSpecimen = () => {
  const { t } = useTranslation('showcase')
  const labels = {
    showLabel: t('samples.toastShowMore'),
    hideLabel: t('samples.toastShowLess'),
  }

  return (
    <Specimen wide label={t('specimens.fold')} layout="column">
      <div className={styles.noteColumn}>
        <Fold {...labels}>
          <p className={styles.sampleText}>{t('samples.foldLong')}</p>
        </Fold>
        <Fold {...labels}>
          <p className={styles.sampleText}>{t('samples.foldShort')}</p>
        </Fold>
        <Fold {...labels} size="touch">
          <p className={styles.sampleText}>{t('samples.foldLong')}</p>
        </Fold>
        <Fold {...labels} lines={3}>
          <p className={styles.sampleText}>{t('samples.foldLong')}</p>
        </Fold>
      </div>
    </Specimen>
  )
}
