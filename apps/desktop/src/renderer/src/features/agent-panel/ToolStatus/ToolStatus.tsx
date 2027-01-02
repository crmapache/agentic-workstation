import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import styles from './ToolStatus.module.scss'
import type { ToolStatusProps } from './ToolStatus.types'
import { metaText } from './ToolStatus.utils'

/**
 * Итог вызова в шапке, как в ACC: «· running», «· waiting for you» у вызова, который
 * ждёт разрешения или экрана, «· waiting while you use the mouse» у Computer Use (ADR 0322), «· 12 lines», «· +2 −1» (большая правка без диффа CLI - «· ±»),
 * «· failed», почему закрыт без результата. Пока модель пишет вызов - сколько строк файла уже
 * написано, на том же месте, где встанет итог.
 */
export const ToolStatus = ({ meta, running, awaiting, wait, writing }: ToolStatusProps) => {
  const { t } = useTranslation()
  const text = running ? '' : metaText(t, meta)
  const isFailed = meta.kind === 'failed' || meta.kind === 'denied'

  if (writing !== undefined) {
    return writing > 0 ? (
      <span className={clsx(styles.meta, styles.running)}>
        {t('agentPanel.feed.tool.lines', { count: writing })}
      </span>
    ) : null
  }

  if (running) {
    if (wait === 'person') {
      return (
        <span className={clsx(styles.meta, styles.running)}>
          {t('agentPanel.feed.tool.waitingForMouse')}
        </span>
      )
    }

    const isAwaiting = awaiting || wait === 'permit'

    return (
      <span className={clsx(styles.meta, isAwaiting ? styles.waiting : styles.running)}>
        {isAwaiting ? t('agentPanel.feed.tool.waitingForYou') : t('agentPanel.feed.tool.running')}
      </span>
    )
  }

  return text ? <span className={clsx(styles.meta, isFailed && styles.failed)}>{text}</span> : null
}
