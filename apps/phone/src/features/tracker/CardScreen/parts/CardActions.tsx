import { useState } from 'react'
import { Check, Pencil, ListStart, RotateCcw, FolderInput } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Button } from '@agentic-workstation/ui/Button'

import styles from '../CardScreen.module.scss'
import { SendDialog } from '../../SendDialog/SendDialog'
import { useRouter } from '../../../../lib/router.store'
import { useCommand } from '../../../../state/commands.hooks'
import { useTrackerBoard } from '../../../../state/planning.queries'
import { useToastStore } from '../../../../state/toast.store'
import { MoveDialog } from './MoveDialog'

/**
 * Кнопки карточки внизу под пальцем (ADR 0259): сделано или снова открыть, правка, перенос в другую
 * колонку и в очередь - у карточки со сценарием. Ждущей «сделано» IDE откажет сама (blocked).
 * Повторяющаяся, отмеченная сделанной, переезжает на следующий срок - об этом говорит уведомление.
 */
export const CardActions = ({
  agentId,
  projectKey,
  card,
}: {
  agentId: string
  projectKey: string
  card: TrackerCardWire
}) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const apply = useCommand(agentId, 'tracker.apply')
  const board = useTrackerBoard(agentId, projectKey).data
  const show = useToastStore((state) => state.show)
  const [isMoving, setIsMoving] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const cardId = card.id

  const handleDone = async () => {
    const data = await apply
      .mutateAsync({
        projectKey,
        op: { kind: 'card.update', cardId, fields: { done: !card.done } },
      })
      .catch(() => null)

    if (data?.repeated) {
      const due = [data.repeated.date, data.repeated.time].filter(Boolean).join(' ')

      show(t('cardEdit.repeated', { due }), undefined, 'neutral')
    }
  }

  const handleMove = (groupId: string) =>
    apply.mutate({ projectKey, op: { kind: 'card.move', cardId, groupId, beforeId: null } })

  return (
    <>
      <div className={styles.actions}>
        <Button
          size="touch"
          variant={card.done ? 'secondary' : 'primary'}
          icon={card.done ? RotateCcw : Check}
          disabled={apply.isPending}
          onClick={() => void handleDone()}>
          {t(card.done ? 'cardEdit.actions.reopen' : 'cardEdit.actions.done')}
        </Button>
        <Button
          size="touch"
          icon={Pencil}
          onClick={() => navigate({ name: 'cardEdit', agentId, projectKey, cardId })}>
          {t('cardEdit.actions.edit')}
        </Button>
        {card.groupId && (
          <Button size="touch" icon={FolderInput} onClick={() => setIsMoving(true)}>
            {t('cardEdit.actions.move')}
          </Button>
        )}
        {card.scenario && !card.done && (
          <Button size="touch" icon={ListStart} onClick={() => setIsSending(true)}>
            {t('cardEdit.actions.send')}
          </Button>
        )}
      </div>
      {card.groupId && (
        <MoveDialog
          key={String(isMoving)}
          open={isMoving}
          board={board}
          groupId={card.groupId}
          busy={apply.isPending}
          onMove={handleMove}
          onClose={() => setIsMoving(false)}
        />
      )}
      {isSending && (
        <SendDialog
          agentId={agentId}
          projectKey={projectKey}
          source={{ kind: 'card', cardId }}
          onClose={() => setIsSending(false)}
        />
      )}
    </>
  )
}
