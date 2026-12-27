import { useState } from 'react'
import { Lock, SquareKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isLockedWith } from '@shared/tracker'
import { canSendCard } from '@shared/tracker-queue-plan'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Modal } from '@agentic-workstation/ui/Modal'

import { useTrackerActions } from '../tracker.actions'
import { useShelfScenarios } from '../tracker.hooks'
import { useTrackerStore } from '../tracker.store'
import { useNow } from '../../../lib/now.hooks'
import { PLACEHOLDER_WORDS } from './CardModal.constants'
import { useCardForm } from './CardModal.hooks'
import styles from './CardModal.module.scss'
import { useSubtaskDrafts } from './CardModal.subtasks.hooks'
import type { CardModalProps } from './CardModal.types'
import { fieldsOf, cardModalTitleKey } from './CardModal.utils'
import { CardFields } from './parts/CardFields'
import { CardFooter } from './parts/CardFooter'
import { CardNotices } from './parts/CardNotices'
import { CardView } from './parts/CardView'

/**
 * Окно карточки. Открытая карточка сначала читается (CardView): заголовок, свойства и описание
 * ровным текстом, а не формой. Edit переводит в правку (CardFields): заголовок, подзаголовок,
 * описание, срок с повтором, приоритет, статус (ADR 0158), сценарий и запуск в срок; Save и
 * Cancel возвращают к чтению. Новая карточка - задача группы - сразу в правке, со своими подзадачами.
 * Карточка со сценарием в работе правит только текст и статус (ADR 0110, 0215).
 */
export const CardModal = (props: CardModalProps) => {
  const { t } = useTranslation()
  const isNew = props.mode === 'new'
  const card = props.mode === 'edit' ? props.card : null
  const form = useCardForm(props)
  const { drafts, draftActions } = useSubtaskDrafts()
  const [editing, setEditing] = useState(isNew)
  const scenarios = useShelfScenarios()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const openSend = useTrackerStore((state) => state.openSend)
  const light = useTrackerStore((state) => state.light)
  const now = useNow(false, 0)
  const today = new Date(now).setHours(0, 0, 0, 0)
  const lock = card?.lock ?? null
  // Выполненную сценарием открывает снятая «сделано» - сразу, тем же Save, как у главного процесса.
  const isLocked = isLockedWith(lock, editing ? form.done : (card?.done ?? false))
  const scenario = editing ? form.scenario : (card?.scenario ?? null)
  // Уже в очереди или ждёт то, чего ни одна очередь не сделает: главный процесс отказал бы. Сценарий -
  // из формы: только что выбранный уходит тем же нажатием.
  const isSendable = card === null || canSendCard({ ...card, scenario })
  const handleClose = () => edit(null)
  const save = async (): Promise<string | null> => {
    if (props.mode === 'edit') {
      const fields = form.changed()

      if (Object.keys(fields).length === 0) return props.card.id

      const { ok } = await apply({ kind: 'card.update', id: props.card.id, fields })

      // Новый срок на недельном листе - новое место: за окном видно, куда карточка встала.
      if (ok && fields.due !== undefined) light(props.card.id)

      return ok ? props.card.id : null
    }

    const { created } = await apply({
      kind: 'card.create',
      groupId: props.groupId,
      fields: form.all(),
      ...(drafts.length > 0 && { subtasks: drafts }),
    })

    return created
  }
  const handleSave = async () => {
    if (!(await save())) return

    if (isNew) handleClose()
    else setEditing(false)
  }
  const handleSend = async () => {
    const cardId = editing ? await save() : (card?.id ?? null)

    if (cardId) openSend({ kind: 'card', cardId })
  }
  const handleDelete = async () => {
    if (card && (await apply({ kind: 'card.delete', id: card.id })).ok) handleClose()
  }
  const handleEdit = () => {
    if (card) form.begin(fieldsOf(card))

    setEditing(true)
  }
  const handleCancel = () => {
    if (isNew) handleClose()
    else setEditing(false)
  }
  const handleToggleDone = () => {
    if (card) void apply({ kind: 'card.update', id: card.id, fields: { done: !card.done } })
  }

  return (
    <Modal
      open
      size="lg"
      icon={SquareKanban}
      title={t(cardModalTitleKey({ isNew, editing }))}
      closeLabel={t('common.close')}
      onClose={handleClose}
      headerActions={
        <HelpButton
          label={t('tracker.cardModal.inputsHelpLabel')}
          title={t('tracker.cardModal.inputsHelpLabel')}
          text={t('tracker.cardModal.inputsHelp', PLACEHOLDER_WORDS)}
          closeLabel={t('common.close')}
        />
      }
      footer={
        <CardFooter
          editing={editing}
          isNew={isNew}
          canSave={form.title.trim() !== ''}
          send={
            scenario
              ? { disabled: (editing && !form.title.trim()) || !isSendable || isLocked }
              : null
          }
          onDelete={() => void handleDelete()}
          onSend={() => void handleSend()}
          onEdit={handleEdit}
          onCancel={handleCancel}
          onSave={() => void handleSave()}
        />
      }>
      <div className={styles.body}>
        {isLocked && lock && (
          <p className={styles.lock}>
            <Lock className={styles.lockIcon} aria-hidden />
            <span
              className={styles.lockText}
              data-case={letterCase(t(`tracker.cardModal.locked.${lock}`))}>
              {t(`tracker.cardModal.locked.${lock}`)}
            </span>
          </p>
        )}
        {editing || !card ? (
          <CardFields
            form={form}
            drafts={drafts}
            draftActions={draftActions}
            scenarios={scenarios}
            board={props.board}
            card={card}
            today={today}
            now={now}
            isLocked={isLocked}
          />
        ) : (
          <CardView card={card} today={today} onToggleDone={handleToggleDone} />
        )}
      </div>
      <CardNotices />
    </Modal>
  )
}
