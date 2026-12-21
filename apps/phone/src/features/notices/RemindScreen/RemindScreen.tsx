import { useTranslation } from 'react-i18next'

import {
  REMINDER_BODY_MAX,
  REMINDER_TITLE_MAX,
} from '@agentic-workstation/remote-protocol/inbox-commands'
import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { RouteOf } from '../../../lib/route.types'
import { Screen } from '../../../shell/Screen/Screen'
import { useRemindScreen } from './RemindScreen.hooks'
import styles from './RemindScreen.module.scss'

/** Напоминание себе на время (ADR 0259): придёт уведомлением IDE и пушем на телефон. */
export const RemindScreen = ({ route }: { route: RouteOf<'remind'> }) => {
  const { t } = useTranslation()
  const { fields, update, ...screen } = useRemindScreen(route)

  return (
    <Screen
      title={t('notices.remind.title')}
      agentId={route.agentId}
      footer={
        <Button
          size="touch"
          variant="primary"
          disabled={!screen.canSubmit}
          onClick={screen.handleSubmit}>
          {t('notices.remind.submit')}
        </Button>
      }>
      <div className={styles.form}>
        <TextField
          size="touch"
          label={t('notices.remind.what')}
          placeholder={t('notices.remind.whatPlaceholder')}
          value={fields.title}
          maxLength={REMINDER_TITLE_MAX}
          onChange={(title) => update({ title })}
        />
        <div className={styles.when}>
          <TextField
            size="touch"
            type="date"
            label={t('notices.remind.date')}
            value={fields.date}
            onChange={(date) => update({ date })}
          />
          <TextField
            size="touch"
            type="time"
            label={t('notices.remind.time')}
            value={fields.time}
            onChange={(time) => update({ time })}
          />
        </div>
        {screen.isPast && <Notice tone="warning">{t('notices.remind.past')}</Notice>}
        <TextArea
          label={t('notices.remind.details')}
          value={fields.body}
          maxLength={REMINDER_BODY_MAX}
          onChange={(body) => update({ body })}
        />
      </div>
    </Screen>
  )
}
