import { useTranslation } from 'react-i18next'

import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../VaultEntryScreen.module.scss'

/**
 * Что за запись: вид, где видна, папка, сайты (на них и только на них ИИ подставит пароль) и что ИИ
 * с ней может. Менять это - за компьютером: сайты решают, куда уйдёт пароль.
 */
export const EntryFacts = ({ entry }: { entry: VaultEntryWire }) => {
  const { t } = useTranslation()

  return (
    <div className={styles.facts}>
      <div className={styles.badges}>
        <Badge variant="soft">{t(`vault.kinds.${entry.kind}`, { defaultValue: entry.kind })}</Badge>
        <Badge variant="soft">
          {entry.scope === 'everywhere' ? t('vault.shared') : t('vault.thisProject')}
        </Badge>
        {entry.folder && <Badge variant="soft">{entry.folder}</Badge>}
        <Badge variant="marker" tone={entry.access === 'deny' ? 'danger' : 'neutral'}>
          {t(`vault.access.${entry.access}`, { defaultValue: entry.access })}
        </Badge>
      </div>
      {entry.urls.length > 0 && (
        <ul className={styles.sites} aria-label={t('vault.sites')}>
          {entry.urls.map((url) => (
            <li key={url} className={styles.site}>
              {url}
            </li>
          ))}
        </ul>
      )}
      {entry.waiting && <p className={styles.lead}>{t('vault.waitingLead')}</p>}
    </div>
  )
}
