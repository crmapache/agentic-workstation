import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

import { ERROR_TITLE_KEYS } from '../NoticeRow.constants'
import styles from '../NoticeRow.module.scss'
import type { NoticeItemProps } from '../NoticeRow.types'
import { useFeedStore } from '../../feed.store'
import { usePanelCapabilities } from '../../panel.queries'
import { LinkedText } from '../../LinkedText/LinkedText'
import { SignInActions } from './SignInActions'

/**
 * Ошибка, как в ACC: плашка Notice тоном ошибки (ADR 0212) - подпись «Error», заголовок своими
 * словами у знакомых сбоев (не вошёл, квота, отказ по условиям) или текст CLI, слова CLI под
 * заголовком тише (адреса и пути в них - ссылки), крестик в тон. Протухший вход - кнопки войти и
 * сменить аккаунт, отказ шлюза из-за параметра выборки - объяснение (как в ACC): параметр послала
 * не панель, а шлюз или прокси из настроек. Но только у живой записи: у прочитанной из истории
 * входить и чинить уже нечего.
 */
export const ErrorRow = ({ item }: NoticeItemProps) => {
  const { t } = useTranslation()
  const isDismissed = useFeedStore((store) => store.dismissed.has(item.id))
  const dismiss = useFeedStore((store) => store.dismiss)
  // Войти заново отсюда - если у провайдера есть вход.
  const canSignIn = usePanelCapabilities().accounts !== 'none'
  // Форк не удалось разрезать на выбранном сообщении - он несёт весь разговор (ACC).
  const text = item.code === 'fork-whole' ? t('agentPanel.rewind.forkWhole') : item.detail
  const titleKey = ERROR_TITLE_KEYS[item.code]
  const title = titleKey ? t(titleKey) : ''

  const handleDismiss = () => dismiss(item.id)

  if (isDismissed) return null

  const cliText = text && (
    <span className={styles.errorText}>
      <LinkedText text={text} pathTone="inherit" />
    </span>
  )
  const isSignIn = item.code === 'not-logged-in' && !item.replayed && canSignIn
  const notes = [
    title && cliText,
    isSignIn && t('agentPanel.notice.sendAgainAfter'),
    item.sampling && !item.replayed && t('agentPanel.notice.sampling'),
  ].filter(Boolean)

  return (
    <Notice
      tone="danger"
      role="alert"
      label={t('agentPanel.notice.errorLabel')}
      detail={notes.length > 0 && notes.map((note, index) => <div key={index}>{note}</div>)}
      actions={isSignIn && <SignInActions />}
      actionsBelow
      onClose={handleDismiss}
      closeLabel={t('agentPanel.notice.dismiss')}>
      {title || cliText}
    </Notice>
  )
}
