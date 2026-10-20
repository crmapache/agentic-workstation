import { useTranslation } from 'react-i18next'

import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../ConversationTabs.module.scss'
import { useRemoteWatchers } from '../../remote.queries'

/**
 * «◉ N» справа в шапке, перед кнопками: сколько устройств сейчас смотрят этот проект
 * с телефона. Что кто-то подключён снаружи, должно быть видно в IDE всегда; никого -
 * ничего не рисуется.
 */
export const RemoteWatchers = ({ projectPath }: { projectPath: string }) => {
  const { t } = useTranslation()
  const count = useRemoteWatchers(projectPath)

  if (count === 0) return null

  return (
    <Tooltip label={t('claudeCode.remote.watching', { count })}>
      <span className={styles.watchers} role="status">
        {t('claudeCode.remote.watchers', { count })}
      </span>
    </Tooltip>
  )
}
