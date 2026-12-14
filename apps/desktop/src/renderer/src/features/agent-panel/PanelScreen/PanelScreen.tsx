import { Notice } from '@agentic-workstation/ui/Notice'

import styles from './PanelScreen.module.scss'
import type { PanelScreenProps } from './PanelScreen.types'

/**
 * Тело экрана бокового меню: заголовок и стрелку назад рисует лист (Sheet), здесь -
 * ряд действий экрана («обновить»), плашка итога последнего действия (Notice, действие в её тоне)
 * и содержимое.
 */
export const PanelScreen = ({
  title,
  actions,
  notice,
  noticeAction,
  children,
}: PanelScreenProps) => (
  <section aria-label={title} className={styles.panelScreen}>
    {actions && <div className={styles.actions}>{actions}</div>}
    {notice && (
      <Notice tone={notice.tone} actions={noticeAction}>
        <span className={styles.noticeText}>{notice.text}</span>
      </Notice>
    )}
    {children}
  </section>
)
