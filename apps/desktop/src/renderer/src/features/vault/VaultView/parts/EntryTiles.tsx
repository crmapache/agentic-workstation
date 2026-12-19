import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Tile } from '@agentic-workstation/ui/Tile'

import styles from '../VaultView.module.scss'
import type { EntryTilesProps } from '../VaultView.types'
import { tileHost, tileDescription } from '../VaultView.utils'
import { ACCESS_TONES } from '../../vault.constants'
import { useVaultStore } from '../../vault.store'
import { ownerLook, iconOwnerOf } from '../../vault.utils'

/**
 * Записи плитками сеткой: значок сервиса, имя, логин или сайт, вид записи; метка доступа ИИ - только когда он
 * не «без вопроса». Подробности - окном. Одна сетка и у раздела, и у папки.
 */
export const EntryTiles = ({ entries, projectPath }: EntryTilesProps) => {
  const { t } = useTranslation()
  const panel = useVaultStore((store) => store.panel)
  const openEntry = useVaultStore((store) => store.openEntry)

  return (
    <div className={styles.grid}>
      {entries.map((entry) => {
        const look = ownerLook(iconOwnerOf(entry))
        const meta = [
          t(`vault.kinds.${entry.kind}`),
          tileHost(entry) ?? '',
          entry.hasTotp ? t('vault.tile.totp') : '',
        ]

        return (
          <Tile
            key={entry.id}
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
            selected={
              panel?.kind === 'entry' && panel.projectPath === projectPath && panel.id === entry.id
            }
            onClick={() => openEntry(projectPath, entry.id)}
          />
        )
      })}
    </div>
  )
}
