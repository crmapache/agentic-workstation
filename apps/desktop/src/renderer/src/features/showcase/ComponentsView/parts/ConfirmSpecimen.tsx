import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import type { ConfirmSample } from '../ComponentsView.types'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Вопрос «точно?» во всех видах: необратимое (красное, имя файла моноширинным), обратимое
 * (главная кнопка, фокус у подтверждения) и пока идёт работа (подтверждение выключено, ошибка
 * под пояснением).
 */
export const ConfirmSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [sample, setSample] = useState<ConfirmSample | null>(null)

  const handleClose = () => setSample(null)

  return (
    <Specimen label={t('specimens.confirmDialog')}>
      <Button variant="secondary" onClick={() => setSample('danger')}>
        {t('samples.openDangerConfirm')}
      </Button>
      <Button variant="secondary" onClick={() => setSample('primary')}>
        {t('samples.openPrimaryConfirm')}
      </Button>
      <Button variant="secondary" onClick={() => setSample('busy')}>
        {t('samples.openBusyConfirm')}
      </Button>
      <ConfirmDialog
        open={sample === 'danger'}
        title={t('samples.trashTitle')}
        subject="src/a.ts"
        subjectCode
        note={t('samples.trashNote')}
        cancelLabel={t('samples.cancel')}
        confirmLabel={t('samples.trashSubmit')}
        onConfirm={handleClose}
        onClose={handleClose}
      />
      <ConfirmDialog
        open={sample === 'primary'}
        title={t('samples.closeTabTitle')}
        subject={t('samples.closeTabSubject')}
        note={t('samples.closeTabNote')}
        cancelLabel={t('samples.cancel')}
        confirmLabel={t('samples.closeTabSubmit')}
        tone="primary"
        focusConfirm
        onConfirm={handleClose}
        onClose={handleClose}
      />
      <ConfirmDialog
        open={sample === 'busy'}
        title={t('samples.removeConnectionTitle')}
        subject="ollama · local"
        note={t('samples.removeConnectionNote')}
        cancelLabel={t('samples.cancel')}
        confirmLabel={t('samples.removeConnectionSubmit')}
        confirmDisabled
        error={t('samples.removeConnectionError')}
        onConfirm={handleClose}
        onClose={handleClose}
      />
    </Specimen>
  )
}
