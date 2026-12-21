import { useTranslation } from 'react-i18next'

import type { TaskRunWire } from '@agentic-workstation/remote-protocol/task-wire-types'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Section } from '@agentic-workstation/ui/Section'

import type { JobRunScreenState } from '../JobRunScreen.hooks'
import styles from '../JobRunScreen.module.scss'
import { momentText } from '../../../../lib/time.utils'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { Markdown } from '../../../../shell/Markdown/Markdown'

/**
 * Что с прогоном: вопросы, которые ждут человека (ответ - в уведомлениях), чего ждёт спящее
 * поручение, почему сбой или пропуск, и отчёт разметкой.
 */
export const RunFacts = ({ run, screen }: { run: TaskRunWire; screen: JobRunScreenState }) => {
  const { t } = useTranslation()
  const why = run.failure
    ? t(`jobs.failures.${run.failure}`, { defaultValue: run.failure })
    : run.skip
      ? t(`jobs.skips.${run.skip}`, { defaultValue: run.skip })
      : ''

  return (
    <div className={styles.facts}>
      {run.questions.length > 0 && (
        <Section size="sm" title={t('jobs.run.questions', { count: run.questions.length })}>
          <ListGroup label={t('jobs.run.questions', { count: run.questions.length })}>
            {run.questions.map((itemId) => (
              <ListRow
                key={itemId}
                title={t('jobs.run.openQuestion')}
                onClick={() => screen.handleOpenQuestion(itemId)}
              />
            ))}
          </ListGroup>
        </Section>
      )}
      {run.wait && (
        <Notice tone="neutral">
          {[
            run.wait.person
              ? t('jobs.run.waitingPerson')
              : t('jobs.run.waiting', { reason: run.wait.reason }),
            run.wait.until > 0 &&
              t('jobs.run.until', { at: momentText(run.wait.until - screen.offset, screen.now) }),
          ]
            .filter(Boolean)
            .join('. ')}
        </Notice>
      )}
      {why && <Notice tone={run.failure ? 'danger' : 'neutral'}>{why}</Notice>}
      {run.detail && <pre className={styles.detail}>{run.detail}</pre>}
      <Section size="sm" title={t('jobs.run.report')}>
        {run.report ? (
          <div
            className={styles.report}
            data-align-ignore="report of any length: the text starts at the padding like any page of prose, it is not a one-line plaque to centre">
            <Markdown text={run.report} />
          </div>
        ) : (
          <Notice tone="neutral">{t('jobs.run.noReport')}</Notice>
        )}
      </Section>
    </div>
  )
}
