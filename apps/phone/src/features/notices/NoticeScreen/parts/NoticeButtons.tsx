import { useTranslation } from 'react-i18next'

import type {
  InboxItemWire,
  InboxActionWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { Button } from '@agentic-workstation/ui/Button'

import styles from '../NoticeScreen.module.scss'
import { WORDS_KINDS } from '../../notices.constants'
import { planOf, footerOf } from '../../notices.utils'
import { openLink } from '../../../../lib/links'
import { useRouter, navigateFromHere } from '../../../../lib/router.store'
import type { Route } from '../../../../lib/routes'
import { useCommand } from '../../../../state/commands.hooks'
import type { QuestionAnswersState } from '../../../../shell/QuestionFields/QuestionFields.hooks'

/**
 * Кнопки открытого уведомления внизу под пальцем (ADR 0245, 0257, 0259). Ответы жмутся в IDE тем же
 * нажатием, что у окна, - со своими словами человека у reply, run и revise и с ответом формы у
 * answer. Карточка, прогон, его разговор, календарь и запись хранилища открываются экранами
 * телефона, адрес https - браузером. Прочие видны, но погашены: их жмут за столом. Пока нажатие
 * идёт, кнопки погашены все - второе нажатие ушло бы вдогонку.
 */
export const NoticeButtons = ({
  agentId,
  item,
  words,
  answers,
}: {
  agentId: string
  item: InboxItemWire
  words: string
  answers: QuestionAnswersState
}) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const act = useCommand(agentId, 'inbox.act')
  const dismiss = useCommand(agentId, 'inbox.dismiss')
  const openChat = useCommand(agentId, 'tasks.openChat')
  const busy = act.isPending || dismiss.isPending || openChat.isPending
  const { actions, needsDismiss } = footerOf(item)

  const labelOf = (action: InboxActionWire) =>
    action.label || t(`notices.actions.${action.kind}`, { defaultValue: action.kind })

  /** Разговор прогона: вкладкой в IDE, а здесь - тем же разговором (tasks.openChat). */
  const handleChat = async (runId: string) => {
    const go = navigateFromHere()
    const opened = await openChat.mutateAsync({ runId }).catch(() => null)

    if (opened) go({ name: 'conversation', agentId, ...opened })
  }

  /** Экран телефона, который открывает кнопка; null - её жмут в IDE. */
  const screenOf = (action: InboxActionWire): Route | null => {
    switch (planOf(action, item)) {
      case 'card':
        return action.card ? { name: 'card', agentId, ...action.card } : null
      case 'run':
        return item.run ? { name: 'jobRun', agentId, ...item.run } : null
      case 'calendar':
        return { name: 'calendar', agentId }
      case 'vault':
        return action.entry && item.project
          ? { name: 'vaultEntry', agentId, projectKey: item.project.key, entryId: action.entry }
          : null
      default:
        return null
    }
  }

  const handlePress = (action: InboxActionWire) => {
    const plan = planOf(action, item)
    const screen = screenOf(action)

    if (screen) return navigate(screen)
    if (plan === 'link' && action.url) return openLink(action.url)
    if (plan === 'chat' && item.run) return void handleChat(item.run.runId)
    if (plan !== 'press') return

    act.mutate({
      itemId: item.id,
      actionId: action.id,
      text: WORDS_KINDS.has(action.kind) ? words.trim() : '',
      ...(action.kind === 'answer' && { answers: answers.answers }),
    })
  }

  const isDisabled = (action: InboxActionWire) =>
    busy || planOf(action, item) === 'computer' || (action.kind === 'answer' && !answers.ready)

  return (
    <div className={styles.actions}>
      {actions.map((action) => (
        <Button
          key={action.id}
          size="touch"
          variant={action.primary ? 'primary' : action.kind === 'dismiss' ? 'ghost' : 'secondary'}
          disabled={isDisabled(action)}
          onClick={() => handlePress(action)}>
          {labelOf(action)}
        </Button>
      ))}
      {needsDismiss && (
        <Button
          size="touch"
          variant="ghost"
          disabled={busy}
          onClick={() => dismiss.mutate({ itemId: item.id })}>
          {t(item.arrivedAt > 0 ? 'notices.actions.dismiss' : 'notices.cancelReminder')}
        </Button>
      )}
    </div>
  )
}
