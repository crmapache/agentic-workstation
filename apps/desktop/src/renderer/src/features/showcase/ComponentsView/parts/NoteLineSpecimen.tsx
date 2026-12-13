import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Служебные строки (NoteLine) во всех тонах: подпись - первое слово, длинный текст переносится
 * к левому краю; идущая - подпись «дышит»; справа - время (meta) и кнопка (action).
 */
export const NoteLineSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen wide label={t('specimens.noteLine')}>
      <div className={styles.noteColumn}>
        <NoteLine label={t('samples.noteContext')}>{t('samples.noteContextText')}</NoteLine>
        <NoteLine label={t('samples.noteRetry')} pending meta={t('samples.noteRetryAside')}>
          {t('samples.noteRetryText')}
        </NoteLine>
        <NoteLine
          label={t('samples.notePanel')}
          tone="accent"
          action={
            <Button size="sm" variant="ghost">
              {t('samples.notePanelAction')}
            </Button>
          }>
          {t('samples.notePanelText')}
        </NoteLine>
        <NoteLine label={t('samples.noteBackground')} tone="warning">
          {t('samples.noteBackgroundText')}
        </NoteLine>
        <NoteLine label={t('samples.noteSession')} tone="danger">
          {t('samples.noteSessionText')}
        </NoteLine>
      </div>
    </Specimen>
  )
}
