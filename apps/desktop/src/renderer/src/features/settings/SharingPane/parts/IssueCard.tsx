import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { TextField } from '@agentic-workstation/ui/TextField'

import { NO_LIMIT, EXPIRY_DAYS, DAILY_TOKENS } from '../SharingPane.constants'
import styles from '../SharingPane.module.scss'
import type { IssueCardProps } from '../SharingPane.types'
import { offerValue, accountName, tokensLabel, providerName } from '../SharingPane.utils'
import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { PickRow } from '../../SettingsDialog/parts/PickRow'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { useProviders } from '../../../../state/providers.queries'
import { useSharingActions } from '../../../../state/sharing.queries'
import { NewKey } from './NewKey'

/** Выпуск ключа: какой аккаунт, кому, на сколько и с каким потолком. Ключ показывается один раз. */
export const IssueCard = ({ offers }: IssueCardProps) => {
  const { t } = useTranslation()
  const { data: providers = [] } = useProviders()
  const { share } = useSharingActions()
  const [picked, setPicked] = useState('')
  const [label, setLabel] = useState('')
  const [days, setDays] = useState(NO_LIMIT)
  const [tokens, setTokens] = useState(NO_LIMIT)
  // Чей это вход, IDE спрашивает у него самого, и это несколько секунд.
  const [isIssuing, setIsIssuing] = useState(false)
  const [issued, setIssued] = useState<{ key: string; label: string } | null>(null)
  const offer = offers.find((one) => offerValue(one) === picked) ?? offers[0]
  const noLimit = { value: NO_LIMIT, label: t('sharing.issue.noLimit') }

  const handleShare = async () => {
    if (!offer) return

    setIsIssuing(true)

    try {
      const key = await share({
        provider: offer.provider,
        accountId: offer.accountId,
        label: label.trim(),
        days: days === NO_LIMIT ? null : Number(days),
        dailyTokens: tokens === NO_LIMIT ? null : Number(tokens),
      })

      setIssued({ key, label: label.trim() })
      setLabel('')
    } finally {
      setIsIssuing(false)
    }
  }

  if (issued) {
    return <NewKey value={issued.key} label={issued.label} onDone={() => setIssued(null)} />
  }

  return (
    <Card title={t('sharing.issue.title')}>
      {offer ? (
        <>
          <div className={rows.rows}>
            <PickRow
              label={t('sharing.issue.account')}
              description={t('sharing.issue.accountText')}
              value={offerValue(offer)}
              options={offers.map((one) => ({
                value: offerValue(one),
                label: `${providerName(providers, one.provider)} · ${accountName(t, offers, one)}`,
                description: one.plan || undefined,
              }))}
              onPick={setPicked}
            />
            <SettingRow label={t('sharing.issue.label')} description={t('sharing.issue.labelText')}>
              <TextField
                label={t('sharing.issue.label')}
                hideLabel
                placeholder={t('sharing.issue.labelPlaceholder')}
                value={label}
                onChange={setLabel}
              />
            </SettingRow>
            <PickRow
              label={t('sharing.issue.expires')}
              description={t('sharing.issue.expiresText')}
              value={days}
              options={[
                { value: NO_LIMIT, label: t('sharing.issue.never') },
                ...EXPIRY_DAYS.map((count) => ({
                  value: String(count),
                  label: t('sharing.issue.days', { count }),
                })),
              ]}
              onPick={setDays}
            />
            <PickRow
              label={t('sharing.issue.daily')}
              description={t('sharing.issue.dailyText')}
              value={tokens}
              options={[
                noLimit,
                ...DAILY_TOKENS.map((count) => ({
                  value: String(count),
                  label: t('sharing.issue.tokens', { tokens: tokensLabel(count) }),
                })),
              ]}
              onPick={setTokens}
            />
          </div>
          <div className={styles.foot}>
            <Button
              variant="primary"
              icon={KeyRound}
              disabled={!label.trim() || isIssuing}
              onClick={() => void handleShare()}>
              {t('sharing.issue.create')}
            </Button>
          </div>
        </>
      ) : (
        <p className={styles.quiet}>{t('sharing.issue.nothing')}</p>
      )}
    </Card>
  )
}
