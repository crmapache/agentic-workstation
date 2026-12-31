import { Bell, AlarmClock, WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { canTidy } from '@shared/inbox'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'
import { Tabs } from '@agentic-workstation/ui/Tabs'

import { useInboxActions } from '../inbox.actions'
import { INBOX_TABS } from '../inbox.constants'
import { useInboxStore } from '../inbox.store'
import { readOf, itemsOf, tabCounts } from '../inbox.utils'
import { InboxCard } from '../InboxCard/InboxCard'
import { ReminderModal } from '../ReminderModal/ReminderModal'
import { TidyNotice } from '../TidyNotice/TidyNotice'
import { useInbox } from '../../../state/inbox.queries'
import { useMarkRead, useRevealed } from './InboxView.hooks'
import styles from './InboxView.module.scss'

/**
 * Уведомления IDE (ADR 0069) - вид середины окна: всё, что ждёт человека, карточками с кнопками
 * ответа, свёрнутыми до шапки (ждущие ответа - раскрыты). Вкладки - входящие, запланированные напоминания и закрытые; «Remind me» - напоминание
 * себе без ИИ, «Clean up» - уборка входящих (ADR 0290).
 */
export const InboxView = () => {
  const { t } = useTranslation()
  const { data } = useInbox()
  const tab = useInboxStore((state) => state.tab)
  const setTab = useInboxStore((state) => state.setTab)
  const reminding = useInboxStore((state) => state.reminding)
  const setReminding = useInboxStore((state) => state.setReminding)
  const actions = useInboxActions()
  const items = itemsOf(data, tab)
  const revealed = useRevealed(data?.items ?? [], items)

  useMarkRead(tab === 'open' ? items : [])

  const counts = tabCounts(data)
  const readIds = readOf(items)
  const canClean = data?.tidy?.state !== 'working' && (data?.items.some(canTidy) ?? false)
  const tabs = INBOX_TABS.map((id) => ({ id, label: t(`inbox.tabs.${id}`), count: counts[id] }))

  // Ход и итог уборки - плашкой над входящими: нажали с другой вкладки - туда и ведёт.
  const handleTidy = () => {
    setTab('open')
    void actions.tidy('inbox:tidy')
  }

  return (
    <div className={styles.view}>
      <PageHeader
        icon={Bell}
        title={t('inbox.title')}
        help={{
          label: t('inbox.help.label'),
          title: t('inbox.help.title'),
          text: t('inbox.help.text'),
          closeLabel: t('common.close'),
        }}
        actions={
          <>
            <Button variant="ghost" icon={WandSparkles} disabled={!canClean} onClick={handleTidy}>
              {t('inbox.actions.tidy')}
            </Button>
            <Button variant="ghost" icon={AlarmClock} onClick={() => setReminding(true)}>
              {t('inbox.actions.remind')}
            </Button>
          </>
        }
        toolbar={
          // Действие над списком - в ряду вкладок, у правого края, и стоит всегда, а нечего делать -
          // неактивно. Строкой над списком оно вставало и пропадало с каждой открытой карточкой
          // (открытая - прочитанная), и весь список прыгал.
          <>
            <Tabs label={t('inbox.tabs.label')} items={tabs} value={tab} onChange={setTab} />
            {tab === 'open' && (
              <Button
                size="sm"
                variant="ghost"
                disabled={readIds.length === 0}
                onClick={() => void actions.dismiss(readIds)}>
                {t('inbox.actions.dismissRead')}
              </Button>
            )}
            {tab === 'done' && (
              <Button
                size="sm"
                variant="ghost"
                disabled={items.length === 0}
                onClick={() => void actions.clearDone()}>
                {t('inbox.actions.clearDone')}
              </Button>
            )}
          </>
        }
      />
      <div className={styles.scroller}>
        <div className={styles.page}>
          {tab === 'open' && data?.tidy && <TidyNotice tidy={data.tidy} />}
          {items.length === 0 ? (
            <EmptyState icon={Bell} title={t(`inbox.empty.${tab}`)} />
          ) : (
            items.map((item) => (
              <InboxCard key={item.id} item={item} highlighted={item.id === revealed} collapsible />
            ))
          )}
        </div>
      </div>
      {reminding && <ReminderModal onClose={() => setReminding(false)} />}
    </div>
  )
}
