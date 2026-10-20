import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { RemotePairingOffer, RemotePendingDevice } from '@shared/remote'

import { Button } from '@amazing-ide/ui/Button'
import { Card } from '@amazing-ide/ui/Card'

import { COUNTDOWN_MS } from '../RemoteScreen.constants'
import styles from '../RemoteScreen.module.scss'
import { timeLeft, qrDataUrl } from '../RemoteScreen.utils'
import { useNow } from '../../clock.hooks'
import { useRemoteActions } from '../../remote.queries'

/**
 * Устройство доказало, что видело код, и ждёт «да». Доказательства мало против того,
 * кто сфотографировал экран и отсканировал первым: это ловит сверка отпечатков глазами.
 */
export const PendingCard = ({ pending }: { pending: RemotePendingDevice }) => {
  const { t } = useTranslation()
  const { approvePairing, cancelPairing } = useRemoteActions()

  return (
    <Card tone="accent" title={t('claudeCode.remote.wantsToPair', { device: pending.label })}>
      <p className={styles.note}>{t('claudeCode.remote.checkFingerprint')}</p>
      <code className={styles.fingerprint}>{pending.fingerprint}</code>
      <div className={styles.buttons}>
        <Button variant="primary" onClick={approvePairing}>
          {t('claudeCode.remote.allowDevice')}
        </Button>
        <Button variant="secondary" onClick={cancelPairing}>
          {t('claudeCode.remote.refuse')}
        </Button>
      </div>
    </Card>
  )
}

/** Код пары: одноразовый, с отсчётом; секрет - в части адреса после #, серверу её не шлют. */
export const OfferCard = ({ offer }: { offer: RemotePairingOffer }) => {
  const { t } = useTranslation()
  const { cancelPairing } = useRemoteActions()
  const now = useNow(true, COUNTDOWN_MS)
  const image = useMemo(() => qrDataUrl(offer.url), [offer.url])
  const left = timeLeft(offer.expiresAt, now)
  const leftText =
    left.unit === 'min'
      ? t('claudeCode.remote.minutesLeft', { count: left.count })
      : t('claudeCode.remote.secondsLeft', { count: left.count })

  return (
    <Card
      title={t('claudeCode.remote.scanThis')}
      description={
        left.count > 0
          ? t('claudeCode.remote.codeNote', { left: leftText })
          : t('claudeCode.remote.expired')
      }>
      <div className={styles.offer}>
        <img className={styles.qr} src={image} alt={t('claudeCode.remote.codeLabel')} />
        <div className={styles.offerSide}>
          <code className={styles.offerUrl}>{offer.url}</code>
          <Button variant="secondary" size="sm" onClick={cancelPairing}>
            {t('claudeCode.remote.stopOffering')}
          </Button>
        </div>
      </div>
    </Card>
  )
}
