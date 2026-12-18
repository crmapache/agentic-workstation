import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Tile } from '@agentic-workstation/ui/Tile'

import type { HarnessTileProps } from '../HarnessView.types'
import { KIND_ICONS, KIND_TONES } from '../../harness.constants'
import { useHarnessStore } from '../../harness.store'
import { nameOf, titleOf, statusOf, summaryOf, triggerLabel } from '../../harness.utils'

/**
 * Элемент харнесса плиткой: над заголовком - настоящее имя (команда вызова), заголовок и суть из
 * карточки ИИ, внизу - когда срабатывает (ADR 0235). Пока карточки нет, заголовок - само имя, и
 * над ним ничего. Не работающий в IDE - тише и с причиной.
 */
export const HarnessTile = ({ item }: HarnessTileProps) => {
  const { t } = useTranslation()
  const openId = useHarnessStore((store) => store.openId)
  const open = useHarnessStore((store) => store.open)
  const status = statusOf(item, t)

  return (
    <Tile
      icon={KIND_ICONS[item.kind]}
      iconTone={KIND_TONES[item.kind]}
      name={item.card ? nameOf(item) : undefined}
      title={titleOf(item)}
      description={summaryOf(item)}
      wrapTitle
      wrapDescription={item.card !== null}
      meta={triggerLabel(item.trigger, t)}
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
