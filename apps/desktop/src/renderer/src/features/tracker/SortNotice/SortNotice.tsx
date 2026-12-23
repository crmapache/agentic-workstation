import { WandSparkles, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { useGroupSorting } from '../tracker-sort.hooks'
import styles from './SortNotice.module.scss'
import type { SortNoticeProps } from './SortNotice.types'
import { SortClock } from './parts/SortClock'

/**
 * Сортировка группы ИИ в фоне (ADR 0275, 0213) - плашкой над её задачами: подпись с часами и Cancel.
 * Отказ - той же плашкой красным: слова провайдеров, Try again и крестик. Удача плашку убирает:
 * порядок видно, а почему он такой - в углу с «Undo».
 */
export const SortNotice = ({ groupId }: SortNoticeProps) => {
  const { t } = useTranslation()
  const { sorting, retry, drop } = useGroupSorting(groupId)

  if (!sorting) return null

  if (!sorting.failure) {
    return (
      <div className={styles.notice}>
        <Notice
          tone="info"
          icon={WandSparkles}
          actions={
            <Button variant="tinted" size="sm" onClick={() => void drop()}>
              {t('tracker.sorting.cancel')}
            </Button>
          }>
          <SortClock since={sorting.since} />
        </Notice>
      </div>
    )
  }

  return (
    <div className={styles.notice}>
      <Notice
        tone="danger"
        role="alert"
        icon={TriangleAlert}
        detail={
          sorting.failure.detail && (
            <Tooltip label={sorting.failure.detail} placement="top">
              <span className={styles.detail}>{sorting.failure.detail}</span>
            </Tooltip>
          )
        }
        actionsBelow
        actions={
          <Button variant="tinted" size="sm" onClick={() => void retry()}>
            {t('tracker.sorting.retry')}
          </Button>
        }
        closeLabel={t('common.close')}
        onClose={() => void drop()}>
        {t(`tracker.sorting.failures.${sorting.failure.error}`)}
      </Notice>
    </div>
  )
}
