import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type { RemoteView } from '@shared/remote'

import { Badge } from '@amazing-ide/ui/Badge'

import { STATE_TONES } from '../RemoteScreen.constants'
import styles from '../RemoteScreen.module.scss'

/**
 * Что со связью сейчас и как идёт путь: THIS IDE → RELAY → DEVICE. Путь нарисован, а
 * не описан: релей - один пересыльный узел, а не сервис, которому отдают разговор.
 */
export const StateCard = ({ view }: { view: RemoteView }) => {
  const { t } = useTranslation()
  const tone = STATE_TONES[view.state]
  const isLive = view.state === 'connected'

  return (
    <section className={styles.stateCard} data-tone={tone} aria-live="polite">
      <div className={styles.stateTop}>
        <Badge tone={tone}>{t(`claudeCode.remote.states.${view.state}.label`)}</Badge>
        <span className={styles.stateAgent}>
          {view.agentId
            ? t('claudeCode.remote.agent', { id: view.agentId })
            : t('claudeCode.remote.noAgent')}
        </span>
      </div>
      <p className={styles.stateHint}>{t(`claudeCode.remote.states.${view.state}.hint`)}</p>
      <ol className={styles.path} aria-label={t('claudeCode.remote.path')}>
        <li className={styles.pathNode}>{t('claudeCode.remote.thisIde')}</li>
        <li className={styles.pathLink} aria-hidden />
        <li className={clsx(styles.pathNode, isLive && styles.pathNodeLive)}>
          {t('claudeCode.remote.relay')}
        </li>
        <li className={styles.pathLink} aria-hidden />
        <li className={styles.pathNode}>{t('claudeCode.remote.device')}</li>
      </ol>
    </section>
  )
}
