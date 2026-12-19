import { BellOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import { WORDS_MAX } from '../notices.constants'
import { isOpen, takesWords, hasComputerButtons } from '../notices.utils'
import type { RouteOf } from '../../../lib/route.types'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Markdown } from '../../../shell/Markdown/Markdown'
import { Screen } from '../../../shell/Screen/Screen'
import { useNoticeScreen } from './NoticeScreen.hooks'
import styles from './NoticeScreen.module.scss'
import { NoticeButtons } from './parts/NoticeButtons'
import { NoticeHead } from './parts/NoticeHead'

/**
 * Уведомление IDE целиком (ADR 0245): заголовок, где и от кого, у разрешения - что хотят сделать,
 * суть разметкой, поле своих слов для reply и run и кнопки внизу под пальцем. Закрытое говорит,
 * чем закрыто, и показывает ход запуска, который начала его кнопка.
 */
export const NoticeScreen = ({ route }: { route: RouteOf<'notice'> }) => {
  const { t } = useTranslation()
  const { agentId, inbox, item, words, setWords, now, offset } = useNoticeScreen(route)

  return (
    <Screen
      title={t(`notices.kinds.${item?.kind ?? 'none'}`, { defaultValue: t('notices.notice') })}
      agentId={agentId}
      footer={
        item && isOpen(item) && <NoticeButtons agentId={agentId} item={item} words={words} />
      }>
      {!inbox.data && !inbox.isError && <LinkWait agentId={agentId} label={t('notices.loading')} />}
      {inbox.isError && !inbox.data && (
        <LoadFailed error={inbox.error} onRetry={() => void inbox.refetch()} />
      )}
      {inbox.data && !item && <EmptyState icon={BellOff} title={t('notices.gone')} />}
      {item && (
        <>
          <NoticeHead item={item} now={now} offset={offset} />
          {item.kind === 'permission' && item.tool && (
            <p className={styles.tool}>{t('notices.wantsTool', { tool: item.tool })}</p>
          )}
          {item.detail && <pre className={styles.detail}>{item.detail}</pre>}
          {item.body && (
            <div className={styles.body}>
              <Markdown text={item.body} />
            </div>
          )}
          {hasComputerButtons(item) && <Notice tone="neutral">{t('notices.atComputer')}</Notice>}
          {takesWords(item) && (
            <TextArea
              label={t('notices.words')}
              placeholder={t('notices.wordsPlaceholder')}
              value={words}
              maxLength={WORDS_MAX}
              onChange={setWords}
            />
          )}
        </>
      )}
    </Screen>
  )
}
