import { useCallback } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Tile } from '@agentic-workstation/ui/Tile'

import styles from '../VaultView.module.scss'
import type { EntryTileProps } from '../VaultView.types'
import { tileHost, tileDescription } from '../VaultView.utils'
import { ACCESS_TONES } from '../../vault.constants'
import { ownerLook, iconOwnerOf } from '../../vault.utils'
import { FavoriteStar } from '../../FavoriteStar/FavoriteStar'

/**
 * Запись плиткой: значок сервиса, имя, логин или сайт, вид записи; метка доступа ИИ - только когда
 * он не «без вопроса». Подробности - окном. Звезда в углу горит у избранной, у остальных
 * появляется под мышью. Плитку несут рукой: она едет за курсором, соседи уступают ей место.
 */
export const EntryTile = ({
  entry,
  selected,
  movable,
  view,
  register,
  onPress,
  onOpen,
  onFavorite,
}: EntryTileProps) => {
  const { t } = useTranslation()
  const { id } = entry
  const look = ownerLook(iconOwnerOf(entry))
  const isLifted = view.draggedId === id
  const shift = view.shifts[id]
  const meta = [
    t(`vault.kinds.${entry.kind}`),
    tileHost(entry) ?? '',
    entry.hasTotp ? t('vault.tile.totp') : '',
  ]

  const handleRef = useCallback((node: HTMLDivElement | null) => register(id, node), [register, id])

  return (
    <div
      ref={handleRef}
      className={clsx(
        styles.slot,
        isLifted && styles.lifted,
        view.droppedId === id && styles.dropped,
      )}
      // eslint-disable-next-line no-restricted-syntax -- сдвиг под рукой меняется на лету
      style={shift ? { transform: `translate(${shift.x}px, ${shift.y}px)` } : undefined}
      onMouseDown={movable ? (event) => onPress(event, id) : undefined}>
      <Tile
        icon={look.icon}
        iconTone={look.tone}
        title={entry.title}
        description={tileDescription(entry) || undefined}
        meta={meta.filter(Boolean).join(' · ')}
        status={
          entry.access !== 'allow' && (
            <Badge tone={ACCESS_TONES[entry.access]}>
              {t(`vault.accessBadge.${entry.access}`)}
            </Badge>
          )
        }
        action={<FavoriteStar favorite={entry.favorite} onChange={onFavorite} />}
        actionShown={entry.favorite}
        movable={movable}
        lifted={isLifted}
        selected={selected}
        onClick={onOpen}
      />
    </div>
  )
}
