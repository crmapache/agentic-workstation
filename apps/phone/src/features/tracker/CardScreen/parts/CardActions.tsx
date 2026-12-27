import { useState } from 'react'
import { Check, Pencil, ListStart, RotateCcw, FolderInput } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerEdit } from '@agentic-workstation/remote-protocol/planning-edit-commands'
import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Button } from '@agentic-workstation/ui/Button'

import styles from '../CardScreen.module.scss'
import { SendDialog } from '../../SendDialog/SendDialog'
import { useRouter } from '../../../../lib/router.store'
import { CommandError } from '../../../../state/command-error'
import { useCommand } from '../../../../state/commands.hooks'
import { failureText } from '../../../../state/commands.utils'
import { useTrackerBoard } from '../../../../state/planning.queries'
import { useToastStore } from '../../../../state/toast.store'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'
import { MoveDialog } from './MoveDialog'

/** Правки, которыми закрывают карточку: отметка и перенос в колонку сделанного. */
type Closing = Extract<TrackerEdit, { kind: 'card.update' | 'card.move' }>

/**
 * Кнопки карточки внизу под пальцем (ADR 0259): сделано или снова открыть, правка, перенос в другую
 * колонку и в очередь - у карточки со сценарием. Ждущей «сделано» IDE откажет сама (blocked).
 * Повторяющаяся, отмеченная сделанной, переезжает на следующий срок - об этом говорит уведомление.
 * Остались неотмеченные подзадачи (ADR 0296) - вопрос, закрыть ли вместе с ними, а не отказ: так же
 * спрашивает окно.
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
  const apply = useCommand(agentId, 'tracker.apply', { quiet: true })
  const board = useTrackerBoard(agentId, projectKey).data
  const show = useToastStore((state) => state.show)
  const [isMoving, setIsMoving] = useState(false)
  const [isSending, setIsSending] = useState(false)
  /** Правка, которой карточку закрывали: ждёт ответа об оставшихся подзадачах. */
  const [closing, setClosing] = useState<Closing | null>(null)
  const cardId = card.id

  const run = async (op: Closing) => {
    try {
      const data = await apply.mutateAsync({ projectKey, op })

      if (!data.repeated) return

      const due = [data.repeated.date, data.repeated.time].filter(Boolean).join(' ')

      show(t('cardEdit.repeated', { due }), undefined, 'neutral')
    } catch (error) {
      if (error instanceof CommandError && error.detail === 'openSubtasks') setClosing(op)
      else show(t('errors.title'), failureText(t, error))
    }
  }
  const handleDone = () => void run({ kind: 'card.update', cardId, fields: { done: !card.done } })
  const handleMove = (groupId: string) =>
    void run({ kind: 'card.move', cardId, groupId, beforeId: null })
  const handleFinish = () => {
    setClosing(null)
    if (closing) void run({ ...closing, finish: true })
  }

  return (
    <>
      <div className={styles.actions}>
        <Button
          size="touch"
          variant={card.done ? 'secondary' : 'primary'}
          icon={card.done ? RotateCcw : Check}
          disabled={apply.isPending}
          onClick={handleDone}>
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
      <ConfirmDialog
        open={closing !== null}
        title={t('cardEdit.close.title')}
        text={t('cardEdit.close.text')}
        confirmLabel={t('cardEdit.close.confirm')}
        tone="primary"
        onConfirm={handleFinish}
        onClose={() => setClosing(null)}
      />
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
