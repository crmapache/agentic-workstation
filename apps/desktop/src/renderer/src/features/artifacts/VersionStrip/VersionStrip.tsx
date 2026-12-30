import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Notice } from '@agentic-workstation/ui/Notice'

import { artifactActions, useArtifactVersions } from '../../../state/artifacts.queries'
import type { VersionStripProps } from './VersionStrip.types'

/**
 * Перед человеком прежняя версия: какая, что в ней было, и куда дальше - листать, вернуть её или крестиком
 * уйти к текущей. Без этой строки старая страница выглядела бы как потерянная правка.
 */
export const VersionStrip = ({ card, version, onPick }: VersionStripProps) => {
  const { t } = useTranslation()
  const [isMissing, setIsMissing] = useState(false)
  const { data: versions = [] } = useArtifactVersions(card)
  const place = versions.findIndex((one) => one.id === version)
  const viewed = versions[place]
  // Новые первыми: «назад» по времени - дальше по списку.
  const earlier = versions[place + 1]
  const later = versions[place - 1]

  if (!viewed || viewed.isShown) return null

  const step = (to: typeof viewed | undefined) => () => {
    setIsMissing(false)
    if (to) onPick(to.isShown ? null : to.id)
  }
  const handleRestore = async () => {
    const isBack = await artifactActions.restore(card.id, viewed.id)
    setIsMissing(!isBack)
    if (isBack) onPick(null)
  }

  return (
    <Notice
      tone={isMissing ? 'warning' : 'neutral'}
      role="note"
      label={t('artifacts.versions.viewing', { number: viewed.number })}
      closeLabel={t('artifacts.versions.toCurrent')}
      onClose={() => onPick(null)}
      actions={
        <>
          <IconButton
            size="sm"
            variant="tinted"
            icon={ChevronLeft}
            label={t('artifacts.versions.earlier')}
            disabled={!earlier}
            onClick={step(earlier)}
          />
          <IconButton
            size="sm"
            variant="tinted"
            icon={ChevronRight}
            label={t('artifacts.versions.later')}
            disabled={!later}
            onClick={step(later)}
          />
          <Button size="sm" variant="tinted" onClick={() => void handleRestore()}>
            {t('artifacts.versions.restore')}
          </Button>
        </>
      }>
      {isMissing
        ? t('artifacts.versions.missing')
        : viewed.note || t(earlier ? 'artifacts.versions.noNote' : 'artifacts.versions.first')}
    </Notice>
  )
}
