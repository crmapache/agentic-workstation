import { Braces, KeyRound, StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../VaultScreen.module.scss'
import { hostOf } from '../../vault.utils'
import { ListRow } from '../../../../shell/ListRow/ListRow'

const KIND_ICONS = { login: KeyRound, note: StickyNote, env: Braces } as const

/**
 * Запись строкой: имя, логин или сайт, общая ли она. Ждущая человека - меткой: её ИИ завёл без
 * значений и ждёт их.
 */
export const EntryRow = ({
  entry,
  onOpen,
}: {
  entry: VaultEntryWire
  onOpen: (entryId: string) => void
}) => {
  const { t } = useTranslation()
  const Icon = KIND_ICONS[entry.kind as keyof typeof KIND_ICONS] ?? KeyRound
  const site = entry.urls[0]
  const said = [
    entry.username || (site ? hostOf(site) : t(`vault.kinds.${entry.kind}`, { defaultValue: '' })),
    entry.scope === 'everywhere' ? t('vault.shared') : '',
    entry.folder,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <ListRow
      title={entry.title}
      description={said || undefined}
      leading={<Icon className={styles.rowIcon} aria-hidden />}
      trailing={
        entry.waiting ? (
          <Badge tone="accent" variant="soft">
            {t('vault.needsValues')}
          </Badge>
        ) : undefined
      }
      onClick={() => onOpen(entry.id)}
    />
  )
}
