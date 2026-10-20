import { useTranslation } from 'react-i18next'

import { FEEDBACK_KINDS, FEEDBACK_MAX_TEXT_CHARS } from '@shared/claude-feedback'

import { Button } from '@amazing-ide/ui/Button'
import { Switch } from '@amazing-ide/ui/Switch'
import { Tabs } from '@amazing-ide/ui/Tabs'
import { TextField } from '@amazing-ide/ui/TextField'

import { useClaudeCodeStore } from '../claude-code.store'
import type { MenuScreenProps } from '../claude.types'
import { useFeedbackState } from '../feedback.queries'
import { logsFit, shortTitle } from '../feedback.utils'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import { KIND_ICONS } from './FeedbackScreen.constants'
import { useFeedbackDraft } from './FeedbackScreen.hooks'
import styles from './FeedbackScreen.module.scss'
import { problemText, resultNotice } from './FeedbackScreen.utils'
import { FeedbackFiles } from './parts/FeedbackFiles'

/**
 * Отзыв автору (строка меню и облачко под полем), как в ACC: вид обращения, текст,
 * почта по желанию, файлы и отладочный отчёт - только у бага, и его можно прочитать
 * целиком до отправки. Уходит автору в телеграм через сервис обратной связи.
 */
export const FeedbackScreen = ({ conversation }: MenuScreenProps) => {
  const { t } = useTranslation()
  const pickMenu = useClaudeCodeStore((store) => store.pickMenu)
  const { data: state } = useFeedbackState()
  const attachments = state?.attachments ?? []
  const { draft, editDraft, email, logsOn, problem, send } = useFeedbackDraft(
    conversation,
    attachments,
  )
  const kinds = FEEDBACK_KINDS.map((id) => ({
    id,
    label: t(`claudeCode.feedback.kinds.${id}.label`),
    icon: KIND_ICONS[id],
  }))
  const tab = conversation?.title ? shortTitle(conversation.title) : ''
  const logsHint = !logsFit(draft.kind)
    ? t('claudeCode.feedback.logsOnlyBug')
    : tab
      ? t('claudeCode.feedback.logsHint', { tab })
      : t('claudeCode.feedback.logsHintNoTab')
  // Пустое поле в самом начале объяснять незачем - об этом просит подсказка в нём самом.
  const shownProblem = problem && draft.text ? problemText(problem, t) : null

  return (
    <PanelScreen
      title={t('claudeCode.menu.titles.feedback.title')}
      notice={resultNotice(draft.result, t)}>
      <Tabs
        label={t('claudeCode.feedback.kindsLabel')}
        items={kinds}
        value={draft.kind}
        onChange={(kind) => editDraft({ kind, result: null })}
      />
      <textarea
        className={styles.message}
        aria-label={t('claudeCode.feedback.message')}
        value={draft.text}
        placeholder={t(`claudeCode.feedback.kinds.${draft.kind}.placeholder`)}
        maxLength={FEEDBACK_MAX_TEXT_CHARS}
        onChange={(event) => editDraft({ text: event.target.value, result: null })}
      />
      <div className={styles.field}>
        <TextField
          label={t('claudeCode.feedback.email')}
          type="email"
          value={email}
          placeholder={t('claudeCode.feedback.emailPlaceholder')}
          onChange={(value) => editDraft({ email: value })}
        />
        <p className={styles.note}>{t('claudeCode.feedback.emailNote')}</p>
      </div>
      <FeedbackFiles attachments={attachments} note={state?.note ?? null} />
      {/* У идеи и привета строка остаётся, выключенной: в ней же записано обещание об
          отчёте, и обещание, которое пропадает на двух видах из трёх, приходится искать. */}
      <div className={styles.field}>
        <Switch
          label={t('claudeCode.feedback.logs')}
          description={logsHint}
          checked={logsOn}
          disabled={!logsFit(draft.kind)}
          onChange={(logs) => editDraft({ logs })}
        />
        {logsOn && (
          <div className={styles.seeWhat}>
            <Button size="sm" variant="ghost" onClick={() => pickMenu('feedbackLog')}>
              {t('claudeCode.feedback.seeWhat')}
            </Button>
          </div>
        )}
      </div>
      <div className={styles.actions}>
        {shownProblem && <span className={styles.problem}>{shownProblem}</span>}
        <Button
          variant="primary"
          disabled={draft.sending || problem !== null}
          onClick={() => void send()}>
          {draft.sending ? t('claudeCode.feedback.sending') : t('claudeCode.feedback.send')}
        </Button>
      </div>
    </PanelScreen>
  )
}
