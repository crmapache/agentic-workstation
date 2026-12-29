import { useState } from 'react'
import type { FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { JoinFault } from '@shared/sharing'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { TextField } from '@agentic-workstation/ui/TextField'

import { JOINED_TONES, REFUSED_STATES } from '../SharingPane.constants'
import styles from '../SharingPane.module.scss'
import type { JoinedCardProps } from '../SharingPane.types'
import { providerName } from '../SharingPane.utils'
import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { useProviders } from '../../../../state/providers.queries'
import { useSharingActions } from '../../../../state/sharing.queries'

/** Чужие ключи: вставить новый, что со связью у прежних. Отказ - под полем до первой правки. */
export const JoinedCard = ({ keys }: JoinedCardProps) => {
  const { t } = useTranslation()
  const { data: providers = [] } = useProviders()
  const { join, leave, retry } = useSharingActions()
  const [value, setValue] = useState('')
  const [fault, setFault] = useState<JoinFault | null>(null)

  const handleChange = (next: string) => {
    setValue(next)
    setFault(null)
  }
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()

    const refused = await join(value)

    setFault(refused)
    if (refused === null) setValue('')
  }

  return (
    <Card title={t('sharing.joined.title')} count={keys.length || undefined}>
      {keys.length > 0 && (
        <div className={rows.rows}>
          {keys.map(({ id, provider, hostLabel, state }) => (
            <SettingRow
              key={id}
              label={providerName(providers, provider)}
              description={
                hostLabel
                  ? t('sharing.joined.from', { name: hostLabel })
                  : t('sharing.joined.unknown')
              }>
              <div className={styles.controls}>
                <Badge variant="soft" tone={JOINED_TONES[state]}>
                  {t(`sharing.joined.states.${state}`)}
                </Badge>
                {REFUSED_STATES.includes(state) && (
                  <Button variant="ghost" size="sm" onClick={() => void retry(id)}>
                    {t('sharing.joined.retry')}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => void leave(id)}>
                  {t('sharing.joined.remove')}
                </Button>
              </div>
            </SettingRow>
          ))}
        </div>
      )}
      <form className={styles.line} onSubmit={(event) => void handleSubmit(event)}>
        <div className={styles.field}>
          <TextField
            label={t('sharing.joined.field')}
            hideLabel
            icon={KeyRound}
            placeholder={t('sharing.joined.placeholder')}
            value={value}
            error={fault ? t(`sharing.joined.faults.${fault}`) : undefined}
            onChange={handleChange}
          />
        </div>
        <Button type="submit" disabled={!value.trim()}>
          {t('sharing.joined.add')}
        </Button>
      </form>
    </Card>
  )
}
