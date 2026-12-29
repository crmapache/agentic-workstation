import { WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import { useGroupSorting } from '../tracker-sort.hooks'
import type { SortNoticeProps } from './SortNotice.types'
import { SortClock } from './parts/SortClock'
import { SortFailed } from './parts/SortFailed'

/**
 * Сортировка группы ИИ в фоне (ADR 0275, 0213) - плашкой над её задачами: подпись с часами и Cancel.
 * Отказ - той же плашкой красным. Удача плашку убирает: порядок видно, а почему он такой - в углу с
 * «Undo». Шириной плашка с карточки под ней: день недели тянется и бывает уже плитки (ADR 0289).
 */
export const SortNotice = ({ groupId, compact = false }: SortNoticeProps) => {
  const { t } = useTranslation()
  const { sorting, retry, drop } = useGroupSorting(groupId)

  if (!sorting) return null

  if (sorting.failure) {
    return (
      <SortFailed
        failure={sorting.failure}
        compact={compact}
        onRetry={() => void retry()}
        onClose={() => void drop()}
      />
    )
  }

  return (
    <Notice
      tone="info"
      icon={compact ? undefined : WandSparkles}
      actions={
        <Button variant="tinted" size="sm" onClick={() => void drop()}>
          {t('tracker.sorting.cancel')}
        </Button>
      }>
      <SortClock since={sorting.since} compact={compact} />
    </Notice>
  )
}
