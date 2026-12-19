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
import { useRouter } from '../../../../lib/router.store'
import { useCommand } from '../../../../state/commands.hooks'

/**
 * Кнопки открытого уведомления внизу под пальцем (ADR 0245). reply, run и dismiss жмутся в IDE тем
 * же нажатием, что у окна, - со своими словами человека у reply и run; open с карточкой ведёт на
 * экран карточки телефона, с адресом https - в браузер телефона. Прочие видны, но погашены: их
 * жмут за столом. Пока нажатие идёт, кнопки погашены все - второе нажатие ушло бы вдогонку.
 */
export const NoticeButtons = ({
  agentId,
  item,
  words,
}: {
  agentId: string
  item: InboxItemWire
  words: string
}) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const act = useCommand(agentId, 'inbox.act')
  const dismiss = useCommand(agentId, 'inbox.dismiss')
  const busy = act.isPending || dismiss.isPending
  const { actions, ownDismiss } = footerOf(item)

  const labelOf = (action: InboxActionWire) =>
    action.label || t(`notices.actions.${action.kind}`, { defaultValue: action.kind })

  const handlePress = (action: InboxActionWire) => {
    const plan = planOf(action)

    if (plan === 'card' && action.card) {
      return navigate({ name: 'card', agentId, ...action.card })
    }

    if (plan === 'link' && action.url) return openLink(action.url)

    if (plan !== 'press') return

    act.mutate({
      itemId: item.id,
      actionId: action.id,
      text: WORDS_KINDS.has(action.kind) ? words.trim() : '',
    })
  }

  return (
    <div className={styles.actions}>
      {actions.map((action) => (
        <Button
          key={action.id}
          size="touch"
          variant={action.primary ? 'primary' : action.kind === 'dismiss' ? 'ghost' : 'secondary'}
          disabled={busy || planOf(action) === 'computer'}
          onClick={() => handlePress(action)}>
          {labelOf(action)}
        </Button>
      ))}
      {!ownDismiss && (
        <Button
          size="touch"
          variant="ghost"
          disabled={busy}
          onClick={() => dismiss.mutate({ itemId: item.id })}>
          {t('notices.actions.dismiss')}
        </Button>
      )}
    </div>
  )
}
