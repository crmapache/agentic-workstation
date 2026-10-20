import { X, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './RemoteAboutScreen.module.scss'

/**
 * Что значит включить удалённый доступ - простыми словами и до переключателя. Это не
 * «посмотреть ленту»: канал пишет агенту, у которого шелл на этой машине, а разговор с
 * кодом идёт через чужой сервер (запечатанным).
 */
export const RemoteAboutScreen = () => {
  const { t } = useTranslation()

  return (
    <PanelScreen title={t('claudeCode.menu.titles.remoteAbout.title')}>
      <p className={styles.prose}>{t('claudeCode.remote.about.first')}</p>
      <p className={styles.prose}>{t('claudeCode.remote.about.second')}</p>
      <ul className={styles.list}>
        <li className={styles.item} data-tone="success">
          <Check className={styles.mark} aria-hidden />
          <span>{t('claudeCode.remote.about.can')}</span>
        </li>
        <li className={styles.item} data-tone="danger">
          <X className={styles.mark} aria-hidden />
          <span>{t('claudeCode.remote.about.cannot')}</span>
        </li>
      </ul>
      <p className={styles.prose}>{t('claudeCode.remote.about.third')}</p>
    </PanelScreen>
  )
}
