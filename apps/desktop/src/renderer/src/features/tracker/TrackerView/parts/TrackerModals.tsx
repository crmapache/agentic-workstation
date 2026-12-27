import type { TrackerModalsProps } from '../TrackerView.types'
import { findCard, entityTexts } from '../TrackerView.utils'
import { useTrackerStore } from '../../tracker.store'
import { ArchiveModal } from '../../ArchiveModal/ArchiveModal'
import { CardModal } from '../../CardModal/CardModal'
import { CloseCardDialog } from '../../CloseCardDialog/CloseCardDialog'
import { EntityModal } from '../../EntityModal/EntityModal'
import { SendModal } from '../../SendModal/SendModal'

/**
 * Окна трекера по центру: карточка, лист или колонка, отправка в очередь, архив и вопрос о
 * подзадачах закрываемой карточки - последним, поверх её окна.
 */
export const TrackerModals = ({ board }: TrackerModalsProps) => {
  const editor = useTrackerStore((state) => state.editor)
  const sending = useTrackerStore((state) => state.sending)
  const dialog = useTrackerStore((state) => state.dialog)
  const closing = useTrackerStore((state) => state.closing)
  const closed = closing && findCard(board, closing.cardId)
  const card = editor?.kind === 'card' ? findCard(board, editor.cardId) : null
  const entity = editor?.kind === 'list' || editor?.kind === 'group' ? editor : null
  const texts = entity && entityTexts(board, entity)

  return (
    <>
      {card && <CardModal key={card.id} mode="edit" card={card} board={board} />}
      {editor?.kind === 'newCard' && (
        <CardModal mode="new" groupId={editor.groupId} board={board} />
      )}
      {entity && texts && (
        <EntityModal key={`${entity.kind}:${entity.id}`} editor={entity} opened={texts} />
      )}
      {sending && <SendModal sending={sending} board={board} />}
      {dialog === 'archive' && <ArchiveModal archived={board.archived} />}
      {closing && closed && <CloseCardDialog card={closed} onAnswer={closing.answer} />}
    </>
  )
}
