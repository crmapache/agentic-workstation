import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { Spinner } from '@agentic-workstation/ui/Spinner'

import { useEntryUses } from '../EntryDetails.hooks'
import styles from '../EntryDetails.module.scss'
import type { RecentUsesProps } from '../EntryDetails.types'
import { momentLabel } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * «Recent use» под строками записи: кто, что и куда подставлял её на этом компьютере, новые
 * первыми; отказ человека или закрытая для ИИ запись - меткой Refused.
 */
export const RecentUses = ({ entryId }: RecentUsesProps) => {
  const clockFormat = useClockFormat()
  const { t } = useTranslation()
  const { isOpen, uses, isFailed, toggle } = useEntryUses(entryId)
  const now = useNow(false, 0)
  const near = {
    today: t('inbox.nearDays.today'),
    tomorrow: t('inbox.nearDays.tomorrow'),
    yesterday: t('inbox.nearDays.yesterday'),
  }

  return (
    <div className={styles.uses}>
      <Disclosure size="md" expanded={isOpen} onClick={toggle}>
        <span className={styles.usesTitle}>{t('vault.uses.title')}</span>
      </Disclosure>
      {isOpen && (
        <div className={styles.usesBody}>
          {isFailed ? (
            <p className={styles.hint}>{t('vault.uses.failed')}</p>
          ) : uses === null ? (
            <Spinner size="sm" tone="neutral" label={t('vault.uses.loading')} />
          ) : uses.length === 0 ? (
            <p className={styles.hint}>{t('vault.uses.empty')}</p>
          ) : (
            <ul className={styles.useList}>
              {uses.map((use, index) => (
                <li key={`${use.at}:${index}`} className={styles.use}>
                  <div className={styles.useText}>
                    <span className={styles.useWhat}>
                      {t(`vault.uses.purposes.${use.purpose}`, { field: use.field })}
                    </span>
                    <span className={styles.useWho}>
                      {[use.who, use.where].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {use.refused && (
                    <Badge tone="danger" variant="soft">
                      {t('vault.uses.refused')}
                    </Badge>
                  )}
                  <span className={styles.useWhen}>
                    {momentLabel(use.at, now, near, clockFormat)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
