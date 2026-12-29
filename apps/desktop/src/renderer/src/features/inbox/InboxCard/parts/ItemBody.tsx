import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { CodeSnippet } from '@agentic-workstation/ui/CodeSnippet'

import styles from '../InboxCard.module.scss'
import type { ItemPartProps } from '../InboxCard.types'
import { subjectOf } from '../InboxCard.utils'
import { NOTICE_REASONS } from '../../inbox.constants'
import { useConversationLog } from '../../../../state/conversation-log.context'

/**
 * Суть уведомления: заголовок, текст в разметке (отчёт, план, сообщение ИИ) той же разметкой, что
 * лента разговора, у разрешения - что именно хотят сделать, у сбоя - почему. Своё уведомление IDE
 * без текста (проверка снова работает, потолок трат, ADR 0241, 0244) говорит причиной.
 */
export const ItemBody = ({ item }: ItemPartProps) => {
  const { t } = useTranslation()
  const log = useConversationLog()
  const subject = subjectOf(item)
  const reason = NOTICE_REASONS.find((one) => one === item.reason && item.kind !== 'failure')
  const plain = <div className={styles.text}>{item.body}</div>

  return (
    <>
      {subject && <div className={styles.title}>{subject}</div>}
      {item.kind === 'failure' && (
        <div className={styles.failure}>
          {t(`tasks.failures.${item.reason}`, { defaultValue: t('tasks.codes.unknown') })}
        </div>
      )}
      {item.kind === 'permission' && (
        <>
          <div className={styles.questionText}>
            {t('inbox.permission.run')}
            <Badge variant="soft">{item.tool}</Badge>
          </div>
          {item.detail && (
            <div className={styles.detail}>
              <CodeSnippet
                code={item.detail}
                copyLabel={t('inbox.permission.copy')}
                copiedLabel={t('inbox.permission.copied')}
              />
            </div>
          )}
        </>
      )}
      {item.body &&
        (log ? (
          <Suspense fallback={plain}>
            <log.Text text={item.body} />
          </Suspense>
        ) : (
          plain
        ))}
      {reason && (
        <div className={styles.text}>{t(`inbox.reasons.${reason}`, { cap: item.detail })}</div>
      )}
      {item.kind === 'failure' && item.detail && <div className={styles.text}>{item.detail}</div>}
    </>
  )
}
