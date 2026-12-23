import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-text'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../WaitsForField.module.scss'
import type { WaitChipProps } from '../WaitsForField.types'
import { CardNumber } from '../../CardNumber/CardNumber'

/**
 * Чип того, чего карточка ждёт: задача - с номером, обстоятельство (ADR 0274) - одним текстом. То,
 * чего ждать уже не надо, - зачёркнуто; крестик снимает ожидание.
 */
export const WaitChip = ({ title, number, done, onRemove }: WaitChipProps) => {
  const { t } = useTranslation()
  const label = numberedTitle({ title, number: number ?? null })

  return (
    <span className={styles.chip}>
      <span
        className={clsx(styles.chipText, done && styles.chipDone)}
        data-case={letterCase(label)}>
        {number !== undefined && <CardNumber number={number} size="xs" />}
        {title}
      </span>
      <IconButton
        icon={X}
        size="xs"
        variant="tinted"
        label={t('tracker.cardModal.removeWait', { wait: label })}
        onClick={onRemove}
      />
    </span>
  )
}
