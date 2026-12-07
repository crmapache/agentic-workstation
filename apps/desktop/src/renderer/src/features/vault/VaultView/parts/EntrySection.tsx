import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Section } from '@agentic-workstation/ui/Section'
import { Tile } from '@agentic-workstation/ui/Tile'

import styles from '../VaultView.module.scss'
import type { EntrySectionProps } from '../VaultView.types'
import { tileHost, tileDescription } from '../VaultView.utils'
import { KIND_ICONS, KIND_TONES, ACCESS_TONES } from '../../vault.constants'
import { useVaultStore } from '../../vault.store'

/**
 * Раздел записей плитками: «This project» или «Everywhere». На плитке - имя, логин или сайт,
 * вид записи; метка доступа ИИ - только когда он не «без вопроса». Подробности - окном.
 */
export const EntrySection = ({ scope, entries, projectPath, isSearching }: EntrySectionProps) => {
  const { t } = useTranslation()
  const panel = useVaultStore((store) => store.panel)
  const openEntry = useVaultStore((store) => store.openEntry)
  const emptyText = isSearching ? t('vault.noMatches') : t(`vault.sectionEmpty.${scope}`)

  return (
    <Section
      title={t(`vault.sections.${scope}`)}
      count={entries.length || undefined}
      description={entries.length ? undefined : emptyText}>
      {entries.length > 0 && (
        <div className={styles.grid}>
          {entries.map((entry) => {
            const meta = [
              t(`vault.kinds.${entry.kind}`),
              tileHost(entry) ?? '',
              entry.hasTotp ? t('vault.tile.totp') : '',
            ]

            return (
              <Tile
                key={entry.id}
                icon={KIND_ICONS[entry.kind]}
                iconTone={KIND_TONES[entry.kind]}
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
                  panel?.kind === 'entry' &&
                  panel.projectPath === projectPath &&
                  panel.id === entry.id
                }
                onClick={() => openEntry(projectPath, entry.id)}
              />
            )
          })}
        </div>
      )}
    </Section>
  )
}
