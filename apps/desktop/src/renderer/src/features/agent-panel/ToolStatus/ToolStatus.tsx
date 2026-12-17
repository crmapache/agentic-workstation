import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import styles from './ToolStatus.module.scss'
import type { ToolStatusProps } from './ToolStatus.types'
import { metaText } from './ToolStatus.utils'

/**
 * Итог вызова в шапке, как в ACC: «· running», «· waiting for you» у вызова, который
 * ждёт разрешения, «· 12 lines», «· +2 −1» (большая правка без диффа CLI - «· ±»),
 * «· failed», почему закрыт без результата. Пока модель пишет вызов - сколько строк файла уже
 * написано, на том же месте, где встанет итог.
 */
export const ToolStatus = ({ meta, running, awaiting, writing }: ToolStatusProps) => {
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
    return (
      <span className={clsx(styles.meta, awaiting ? styles.waiting : styles.running)}>
        {awaiting ? t('agentPanel.feed.tool.waitingForYou') : t('agentPanel.feed.tool.running')}
      </span>
    )
  }

  return text ? <span className={clsx(styles.meta, isFailed && styles.failed)}>{text}</span> : null
}
