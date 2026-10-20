import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Card } from '@amazing-ide/ui/Card'
import { Menu } from '@amazing-ide/ui/Menu'
import { MenuItem } from '@amazing-ide/ui/MenuItem'
import { Switch } from '@amazing-ide/ui/Switch'

import { useClaudeCodeStore } from '../claude-code.store'
import { useRemoteView, useRemoteActions } from '../remote.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './RemoteScreen.module.scss'
import { DeviceList } from './parts/DeviceList'
import { OfferCard, PendingCard } from './parts/PairingCards'
import { RelayField } from './parts/RelayField'
import { StateCard } from './parts/StateCard'

/**
 * Удалённый доступ с телефона (Remote access), как в ACC: что со связью, пускать ли,
 * через какой релей, пара по коду и кто уже спарен. Чтение «что уходит» - отдельным
 * экраном за строкой внизу: его надо прочесть до переключателя, но не листать каждый раз.
 */
export const RemoteScreen = () => {
  const { t } = useTranslation()
  const { data: view } = useRemoteView()
  const { setEnabled, startPairing } = useRemoteActions()
  const pickMenu = useClaudeCodeStore((store) => store.pickMenu)

  if (!view) return null

  const canPair = view.enabled && !view.pairing && !view.pending

  return (
    <PanelScreen title={t('claudeCode.menu.titles.remote.title')}>
      <StateCard view={view} />
      <Card>
        <Switch
          label={t('claudeCode.remote.allow')}
          description={t('claudeCode.remote.allowHint')}
          checked={view.enabled}
          onChange={setEnabled}
        />
      </Card>
      <RelayField key={view.relay} view={view} />
      {!view.keysKept && <p className={styles.note}>{t('claudeCode.remote.noSafe')}</p>}
      {view.pending && <PendingCard pending={view.pending} />}
      {view.pairing && !view.pending && <OfferCard offer={view.pairing} />}
      {canPair && (
        <div className={styles.pairRow}>
          <Button variant="primary" onClick={startPairing}>
            {t('claudeCode.remote.pairDevice')}
          </Button>
        </div>
      )}
      {view.devices.length > 0 && <DeviceList devices={view.devices} />}
      <Menu label={t('claudeCode.remote.whatTravels')}>
        <MenuItem
          icon={Info}
          iconTone="info"
          label={t('claudeCode.remote.whatTravels')}
          description={t('claudeCode.remote.whatTravelsSub')}
          chevron
          onSelect={() => pickMenu('remoteAbout')}
        />
      </Menu>
      {view.fingerprint && (
        <div className={styles.field}>
          <span className={styles.note}>{t('claudeCode.remote.fingerprint')}</span>
          <code className={styles.fingerprint}>{view.fingerprint}</code>
        </div>
      )}
    </PanelScreen>
  )
}
