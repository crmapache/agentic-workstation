import { useState } from 'react'
import { Columns3, SquareKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Switch } from '@agentic-workstation/ui/Switch'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'
import styles from './EntityModal.module.scss'
import type { EntityModalProps } from './EntityModal.types'
import { entityOp } from './EntityModal.utils'

/**
 * Лист или колонка канбана: название и описание (у колонки - подзаголовок), у колонки ещё «здесь
 * сделанное» (ADR 0289): перенесённая в неё карточка сделана, а отмеченная уезжает в неё сама.
 */
export const EntityModal = ({ editor, opened }: EntityModalProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const edit = useTrackerStore((state) => state.edit)
  const [title, setTitle] = useState(opened.title)
  const [subtitle, setSubtitle] = useState(opened.subtitle)
  const [done, setDone] = useState(opened.done)
  const isList = editor.kind === 'list'

  const handleClose = () => edit(null)
  const handleSave = async () => {
    const op = entityOp(editor, opened, { title, subtitle, done })

    if (!op || (await apply(op)).ok) handleClose()
  }

  return (
    <Modal
      open
      icon={isList ? SquareKanban : Columns3}
      title={t(isList ? 'tracker.entity.editList' : 'tracker.entity.editGroup')}
      closeLabel={t('common.close')}
      onClose={handleClose}
      footer={
        <div className={styles.footer}>
          <Button variant="ghost" onClick={handleClose}>
            {t('tracker.entity.cancel')}
          </Button>
          <Button variant="primary" disabled={!title.trim()} onClick={() => void handleSave()}>
            {t('tracker.entity.save')}
          </Button>
        </div>
      }>
      <form
        className={styles.body}
        onSubmit={(event) => {
          event.preventDefault()
          if (title.trim()) void handleSave()
        }}>
        <TextField
          data-autofocus
          label={t('tracker.entity.title')}
          value={title}
          onChange={setTitle}
        />
        {isList ? (
          <TextArea
            label={t('tracker.entity.description')}
            value={subtitle}
            onChange={setSubtitle}
          />
        ) : (
          <TextField label={t('tracker.entity.subtitle')} value={subtitle} onChange={setSubtitle} />
        )}
        {done !== null && (
          <Switch
            checked={done}
            label={t('tracker.entity.doneColumn')}
            description={t('tracker.entity.doneColumnNote')}
            onChange={setDone}
          />
        )}
      </form>
    </Modal>
  )
}
