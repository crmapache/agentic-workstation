import { useTranslation } from 'react-i18next'

import { IconPlaque } from '@agentic-workstation/ui/IconPlaque'

import { HANG_UP_ICON } from './WalkthroughPanel.constants'
import { usePanel } from './WalkthroughPanel.hooks'
import styles from './WalkthroughPanel.module.scss'
import { CallControls } from './parts/CallControls'
import { ShowTools } from './parts/ShowTools'

/**
 * Пульт звонка у правого края экрана (ADR 0135, 0140, 0153): столбик значков, как капсула внизу, -
 * что делает звонок, трубка, а ниже маркер и «стереть» на весь звонок с экраном. Пауза и микрофон -
 * в капсуле (ADR 0150). Кончился звонок - пульт ещё миг стоит с красной трубкой, чтобы конец не
 * прошёл незаметно.
 */
export const WalkthroughPanel = () => {
  const { t } = useTranslation()
  const { view, pick, erase, hangUp } = usePanel()

  return (
    <div
      className={styles.panel}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t('walkthrough.panel.label')}>
      {view.call ? (
        <>
          <CallControls call={view.call} onHangUp={hangUp} />
          {view.tools && <ShowTools tools={view.tools} onPick={pick} onErase={erase} />}
        </>
      ) : (
        <div className={styles.slot} role="status" aria-label={t('walkthrough.panel.ended')}>
          <IconPlaque icon={HANG_UP_ICON} tone="danger" />
        </div>
      )}
    </div>
  )
}
