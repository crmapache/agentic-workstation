import { useState } from 'react'
import { FileText, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { HARNESS_FILE } from '@shared/project-harness'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'

import { FILE_TONES } from '../ProjectOnlyCard.constants'
import styles from '../ProjectOnlyCard.module.scss'
import type { HarnessFileRowProps } from '../ProjectOnlyCard.types'
import { momentLabel } from '../../../../lib/dates.utils'
import { useClockFormat } from '../../../../state/ide-prefs.queries'
import { useNearDays } from '../../../../state/near-days.hooks'
import { FileDiff } from './FileDiff'

/** HARNESS.md: подтверждён ли он, чем отличается от подтверждённого, открыть и подтвердить. */
export const HarnessFileRow = ({ file, isBusy, onOpen, onApprove }: HarnessFileRowProps) => {
  const { t } = useTranslation()
  const words = useNearDays()
  const clockFormat = useClockFormat()
  const [now] = useState(Date.now)
  const { status, hash, approvedAt, diff } = file
  const canApprove = hash !== null && status !== 'approved'

  return (
    <section className={styles.block}>
      <div className={styles.row}>
        <span className={styles.name}>{HARNESS_FILE}</span>
        <Badge variant="soft" tone={FILE_TONES[status]}>
          {t(`harness.only.file.${status}`)}
        </Badge>
        {approvedAt !== null && (
          <span className={styles.note}>
            {t('harness.only.file.approvedAt', {
              when: momentLabel(approvedAt, now, words, clockFormat),
            })}
          </span>
        )}
        <span className={styles.actions}>
          {status !== 'missing' && onOpen && (
            <Button size="sm" variant="ghost" icon={FileText} onClick={onOpen}>
              {t('harness.only.file.open')}
            </Button>
          )}
          {canApprove && (
            <Button size="sm" icon={ShieldCheck} disabled={isBusy} onClick={() => onApprove(hash)}>
              {t('harness.only.file.approve')}
            </Button>
          )}
        </span>
      </div>
      {diff.length > 0 && <FileDiff rows={diff} />}
    </section>
  )
}
