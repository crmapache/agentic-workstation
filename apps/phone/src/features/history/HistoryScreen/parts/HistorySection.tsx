import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'
import type { OpenedConversationWire } from '@agentic-workstation/remote-protocol/wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'
import { Spinner } from '@agentic-workstation/ui/Spinner'

import styles from '../HistoryScreen.module.scss'
import { useCanDelete, useDeletedNotice } from '../../../conversation/conversation-delete.hooks'
import { useNow } from '../../../../lib/now.hooks'
import type { RouteOf } from '../../../../lib/route.types'
import { navigateFromHere } from '../../../../lib/router.store'
import { sinceText } from '../../../../lib/time.utils'
import { useCommand } from '../../../../state/commands.hooks'
import { failureText } from '../../../../state/commands.utils'
import { useHistory } from '../../../../state/remote.queries'
import type { MirroredInventory } from '../../../../state/remote.types'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'
import { PathText } from '../../../../shell/PathText/PathText'

/**
 * Прошлые разговоры одного провайдера: свежие сверху, когда менялись, открыт ли уже вкладкой.
 * Нажатие открывает разговор в IDE (или берёт открытую вкладку) и ведёт в него; корзина справа
 * удаляет его насовсем через «точно?» (ADR 0155). У закрытого проекта строки только читаются -
 * открыть или удалить разговор можно, только открыв проект.
 */
export const HistorySection = ({
  route,
  provider,
  inventory,
  canOpen,
}: {
  route: RouteOf<'history'>
  provider: ProviderCaps
  inventory: MirroredInventory
  canOpen: boolean
}) => {
  const { t } = useTranslation()
  const { agentId, projectKey } = route
  const history = useHistory(agentId, projectKey, provider.id)
  const open = useCommand(agentId, 'conversation.openHistory')
  // Удалить можно только в открытом проекте (как и продолжить); список после - заново.
  const canDelete = useCanDelete(agentId) && canOpen
  const remove = useCommand(agentId, 'conversation.deleteHistory', {
    invalidates: ['history', agentId, projectKey],
  })
  const notice = useDeletedNotice()
  const [deleting, setDeleting] = useState<string | null>(null)
  const now = useNow(60_000)
  const offset = inventory.at - inventory.receivedAt
  const entries = history.data?.entries ?? []

  const handleDelete = async (sessionId: string) => {
    const data: unknown = await remove
      .mutateAsync({ projectKey, provider: provider.id, sessionId })
      .catch(() => null)

    // Отказ уже сказан уведомлением команды.
    if (data !== null) notice(data)
  }

  const handleOpen = async (sessionId: string) => {
    if (open.isPending) return

    const navigate = navigateFromHere()
    const data = (await open
      .mutateAsync({ projectKey, provider: provider.id, sessionId })
      .catch(() => null)) as OpenedConversationWire | null

    if (data?.conversationId) {
      navigate({ name: 'conversation', agentId, projectKey, conversationId: data.conversationId })
    }
  }

  return (
    <Section
      size="sm"
      title={provider.label}
      count={history.data ? entries.length : undefined}
      description={history.data && entries.length === 0 ? t('history.empty') : undefined}>
      {history.isPending && <Spinner size="md" label={t('history.loading')} />}
      {history.isError && (
        <div className={styles.failed}>
          <p className={styles.error}>{failureText(t, history.error)}</p>
          <Button size="touch" onClick={() => void history.refetch()}>
            {t('history.retry')}
          </Button>
        </div>
      )}
      {entries.length > 0 && (
        <ListGroup label={provider.label}>
          {entries.map((entry) => (
            <ListRow
              key={entry.sessionId}
              title={entry.title ? <PathText text={entry.title} /> : t('history.untitled')}
              description={sinceText(t, entry.updatedAt, now, offset)}
              trailing={entry.isOpen && <Badge tone="success">{t('history.open')}</Badge>}
              aside={
                canDelete && (
                  <IconButton
                    icon={Trash2}
                    size="touch"
                    label={t('history.delete')}
                    disabled={remove.isPending}
                    onClick={() => setDeleting(entry.sessionId)}
                  />
                )
              }
              onClick={canOpen ? () => void handleOpen(entry.sessionId) : undefined}
            />
          ))}
        </ListGroup>
      )}
      {history.data?.more && <p className={styles.note}>{t('history.more')}</p>}
      <ConfirmDialog
        open={deleting !== null}
        title={t('conversation.delete.title')}
        text={t('conversation.delete.text')}
        confirmLabel={t('conversation.delete.button')}
        onConfirm={() => deleting && void handleDelete(deleting)}
        onClose={() => setDeleting(null)}
      />
    </Section>
  )
}
