import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Tile } from '@agentic-workstation/ui/Tile'

import type { HarnessTileProps } from '../HarnessView.types'
import { KIND_ICONS, KIND_TONES } from '../../harness.constants'
import { useHarnessStore } from '../../harness.store'
import { titleOf, statusOf, summaryOf, triggerLabel } from '../../harness.utils'

/**
 * Элемент харнесса плиткой: заголовок и суть из карточки ИИ (пока её нет - имя и описание из
 * файла), ниже - когда срабатывает и исходное имя. Не работающий в IDE - тише и с причиной.
 */
export const HarnessTile = ({ item }: HarnessTileProps) => {
  const { t } = useTranslation()
  const openId = useHarnessStore((store) => store.openId)
  const open = useHarnessStore((store) => store.open)
  const status = statusOf(item, t)
  const meta = [triggerLabel(item.trigger, t), item.card ? item.name : null]

  return (
    <Tile
      icon={KIND_ICONS[item.kind]}
      iconTone={KIND_TONES[item.kind]}
      title={titleOf(item)}
      description={summaryOf(item)}
      wrapTitle
      wrapDescription={item.card !== null}
      meta={meta.filter(Boolean).join(' · ')}
      status={
        status && (
          <Badge variant="soft" tone={status.tone}>
            {status.label}
          </Badge>
        )
      }
      muted={item.inactive !== null}
      selected={openId === item.id}
      onClick={() => open(item.id)}
    />
  )
}
