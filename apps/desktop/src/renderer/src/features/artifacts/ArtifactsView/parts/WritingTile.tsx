import { X, Shapes, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { WRITING_TICK_MS } from '../ArtifactsView.constants'
import styles from '../ArtifactsView.module.scss'
import type { WritingTileProps } from '../ArtifactsView.types'
import { WRITING_FAILURE_KEYS } from '../../artifacts.constants'
import { waitClock } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'
import { artifactActions } from '../../../../state/artifacts.queries'

/**
 * Страница, которую ИИ пишет в фоне (ADR 0213), - на месте, где она встанет: слова просьбы, часы и
 * отмена. Не вышло - почему и ещё раз теми же словами.
 */
export const WritingTile = ({ writing }: WritingTileProps) => {
  const { t } = useTranslation()
  const { id, wish, since, failure } = writing
  const now = useNow(failure === null, WRITING_TICK_MS)

  return (
    <article className={styles.tile}>
      <div className={styles.blank} role={failure ? 'alert' : 'status'}>
        {failure ? (
          <TriangleAlert className={styles.failedIcon} aria-hidden />
        ) : (
          <Shapes className={styles.writingIcon} aria-hidden />
        )}
        <span className={styles.writingText}>
          {failure ? t(WRITING_FAILURE_KEYS[failure.error]) : t('artifacts.writing.text')}
        </span>
        {!failure && <span className={styles.clock}>{waitClock(Math.max(0, now - since))}</span>}
        {failure && (
          <Button size="sm" onClick={() => void artifactActions.retryWriting(id)}>
            {t('artifacts.writing.retry')}
          </Button>
        )}
      </div>
      <div className={styles.name}>
        <span className={styles.wish}>{wish}</span>
        <IconButton
          size="sm"
          icon={X}
          label={t(failure ? 'artifacts.writing.dismiss' : 'artifacts.writing.cancel')}
          onClick={() => void artifactActions.dropWriting(id)}
        />
      </div>
    </article>
  )
}
