import { Sparkles, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import type { NoticeTone } from '@agentic-workstation/ui/Notice.types'

import { TINTED_SAMPLE_TONES } from '../ComponentsView.constants'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Кнопки tinted внутри плашки (Notice), как накладка в карточке встречи: красной, жёлтой и
 * спокойной - все кнопки в её тоне; последняя - с открытым меню.
 */
export const TintedButtonsSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen label={t('specimens.buttonsTinted')}>
      {TINTED_SAMPLE_TONES.map((tone: NoticeTone, index) => (
        <Notice
          key={tone}
          tone={tone}
          actions={
            <>
              <Button variant="tinted" size="sm" icon={CheckCheck}>
                {t('samples.markSeen')}
              </Button>
              <Button variant="tinted" size="sm" icon={Sparkles} menu aria-expanded={index === 2}>
                {t('samples.askAi')}
              </Button>
            </>
          }>
          {t('samples.noticeOverlap')}
        </Notice>
      ))}
    </Specimen>
  )
}
