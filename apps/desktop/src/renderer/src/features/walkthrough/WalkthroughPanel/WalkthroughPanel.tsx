import { useTranslation } from 'react-i18next'

import { IconPlaque } from '@agentic-workstation/ui/IconPlaque'

import { HANG_UP_ICON } from './WalkthroughPanel.constants'
import { usePanel } from './WalkthroughPanel.hooks'
import styles from './WalkthroughPanel.module.scss'
import { CallControls } from './parts/CallControls'
import { ShowTools } from './parts/ShowTools'

/**
 * Пульт звонка у правого края экрана (ADR 0135, 0138, 0140): что делает звонок и трубка, а пока
 * идёт показ - ниже маркер и «стереть». Пауза и микрофон - в капсуле внизу (ADR 0150). Стоит, пока
 * идёт показ или человек вне IDE; кончился звонок - пульт ещё миг пишет об этом, чтобы конец не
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
        <div className={styles.tool} role="status">
          <IconPlaque icon={HANG_UP_ICON} />
          <span className={styles.caption}>{t('walkthrough.panel.ended')}</span>
        </div>
      )}
    </div>
  )
}
