import { useTranslation } from 'react-i18next'

import type { RemoteDevice } from '@shared/remote'

import { Button } from '@amazing-ide/ui/Button'
import { Card } from '@amazing-ide/ui/Card'

import { SEEN_TICK_MS } from '../RemoteScreen.constants'
import styles from '../RemoteScreen.module.scss'
import { formatAgo } from '../../claude.utils'
import { useNow } from '../../clock.hooks'
import { useRemoteActions } from '../../remote.queries'

/**
 * Спаренные устройства. «Когда слышали» - потому что отзыв только руками, а ключ на
 * телефоне не стареет: устаревшее видно лишь по тому, что его месяц не было рядом.
 * Revoke действует сразу и при выключенном телефоне - его кадры просто перестают
 * открываться.
 */
export const DeviceList = ({ devices }: { devices: RemoteDevice[] }) => {
  const { t } = useTranslation()
  const { revoke } = useRemoteActions()
  const now = useNow(devices.length > 0, SEEN_TICK_MS)

  return (
    <Card title={t('claudeCode.remote.pairedDevices')}>
      <ul className={styles.devices}>
        {devices.map((device) => (
          <li key={device.id} className={styles.device}>
            <span className={styles.deviceText}>
              <span className={styles.deviceLabel}>{device.label}</span>
              <span className={styles.deviceMeta}>
                {device.lastSeenAt > 0
                  ? t('claudeCode.remote.seen', {
                      fingerprint: device.fingerprint,
                      when: formatAgo(device.lastSeenAt, now),
                    })
                  : device.fingerprint}
              </span>
            </span>
            <Button variant="secondary" size="sm" onClick={() => revoke(device.id)}>
              {t('claudeCode.remote.revoke')}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
