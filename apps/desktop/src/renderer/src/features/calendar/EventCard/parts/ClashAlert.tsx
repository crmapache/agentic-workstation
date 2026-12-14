import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

import type { ClashAlertProps } from '../EventCard.types'
import { OverlapActions } from '../../OverlapActions/OverlapActions'
import { clockLabel } from '../../../../lib/dates.utils'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Накладка в карточке - плашкой Notice (ADR 0212): с какой встречей и в какое время, значок у
 * первой строки, под текстом «видел» и «Ask AI» в тоне плашки. Красная - накладка, жёлтая - одна
 * из двух под вопросом, просмотренная - нейтральная и с «снова подсвечивать».
 */
export const ClashAlert = ({ overlap, meeting, seen, source }: ClashAlertProps) => {
  const clockFormat = useClockFormat()
  const { t } = useTranslation()

  return (
    <Notice
      tone={seen ? 'neutral' : overlap.soft ? 'warning' : 'danger'}
      icon={TriangleAlert}
      role="none"
      detail={[
        source,
        `${clockLabel(overlap.start, clockFormat)} - ${clockLabel(overlap.end, clockFormat)}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      actions={<OverlapActions overlapKey={overlap.key} seen={seen} />}
      actionsBelow>
      {t(seen ? 'calendar.event.clashSeen' : 'calendar.event.clash', {
        title: meeting.event.title || t('calendar.event.noTitle'),
      })}
    </Notice>
  )
}
