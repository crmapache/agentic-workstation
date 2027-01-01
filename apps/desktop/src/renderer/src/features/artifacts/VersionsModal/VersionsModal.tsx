import { useState } from 'react'
import { History } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Notice } from '@agentic-workstation/ui/Notice'

import { momentLabel } from '../../../lib/dates.utils'
import { artifactActions, useArtifactVersions } from '../../../state/artifacts.queries'
import { useArtifactsStore } from '../../../state/artifacts.store'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { useNearDays } from '../../../state/near-days.hooks'
import styles from './VersionsModal.module.scss'
import type { VersionsModalProps } from './VersionsModal.types'

/** Прежние версии: агент правит одну и ту же страницу, поэтому вернуть старую должно быть просто. */
export const VersionsModal = ({ card, onClose }: VersionsModalProps) => {
  const { t } = useTranslation()
  const format = useClockFormat()
  const words = useNearDays()
  const [now] = useState(Date.now)
  const [isMissing, setIsMissing] = useState(false)
  const { data: versions = [] } = useArtifactVersions(card)

  const handleRestore = async (version: string) => {
    const isBack = await artifactActions.restore(card.id, version)
    setIsMissing(!isBack)
    if (isBack) useArtifactsStore.getState().followCurrent(card.id)
  }

  return (
    <Modal
      open
      icon={History}
      title={t('artifacts.versions.title')}
      description={card.title}
      closeLabel={t('common.close')}
      onClose={onClose}>
      <ul className={styles.versions}>
        {versions.map((version, index) => (
          <li key={version.id} className={styles.version}>
            <span className={styles.about}>
              <b className={styles.when}>{momentLabel(version.at, now, words, format)}</b>
              <small className={styles.note}>
                {t('artifacts.versions.row', {
                  number: version.number,
                  note:
                    version.note ||
                    t(
                      index === versions.length - 1
                        ? 'artifacts.versions.first'
                        : 'artifacts.versions.noNote',
                    ),
                })}
              </small>
            </span>
            {version.isShown ? (
              <Badge variant="soft" tone="success">
                {t('artifacts.versions.shown')}
              </Badge>
            ) : (
              <Button size="sm" onClick={() => void handleRestore(version.id)}>
                {t('artifacts.versions.restore')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {isMissing && (
        <Notice tone="warning" role="alert">
          {t('artifacts.versions.missing')}
        </Notice>
      )}
      {card.access === 'public' && (
        <p className={styles.hint}>{t('artifacts.versions.publicHint')}</p>
      )}
    </Modal>
  )
}
