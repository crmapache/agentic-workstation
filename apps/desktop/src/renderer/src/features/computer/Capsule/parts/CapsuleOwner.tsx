import { useTranslation } from 'react-i18next'

import type { CapsuleOwnerProps } from '../Capsule.types'
import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../../lib/provider-panels.constants'
import styles from './CapsuleOwner.module.scss'

/**
 * Чья работа на экране (ADR 0253) - тихая строка над действием: имя проекта, как на его вкладке, и
 * провайдер значком и именем его панели. Провайдер не назвался (процесс без разговора) - только
 * проект. Справа - note: через сколько ИИ начнёт сам (ADR 0322).
 */
export const CapsuleOwner = ({ provider, name, note }: CapsuleOwnerProps) => {
  const { t } = useTranslation()
  const ProviderIcon = provider && PROVIDER_ICONS[provider]

  return (
    <span className={styles.owner}>
      <span className={styles.project}>{name}</span>
      {provider && ProviderIcon && (
        <>
          <ProviderIcon className={styles.providerIcon} aria-hidden />
          <span className={styles.provider}>{t(PROVIDER_LABEL_KEYS[provider])}</span>
        </>
      )}
      {note && <span className={styles.note}>{note}</span>}
    </span>
  )
}
