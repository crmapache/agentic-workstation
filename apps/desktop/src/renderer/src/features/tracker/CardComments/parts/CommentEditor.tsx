import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { TrackerDue } from '@shared/tracker'

import { Button } from '@agentic-workstation/ui/Button'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import styles from '../CardComments.module.scss'
import type { CommentEditorProps } from '../CardComments.types'
import { DuePicker } from '../../DuePicker/DuePicker'
import { CommentFiles } from './CommentFiles'

/**
 * Правка комментария на месте: текст, какие файлы убрать и у открытого пункта - срок проверки
 * (перенести, ADR 0237). Новых файлов правка не берёт - новое по задаче идёт новым комментарием,
 * лог дописывается, а не переписывается. Пустым комментарий не сохраняется - его удаляют из меню.
 */
export const CommentEditor = ({ comment, today, onCancel, onSave }: CommentEditorProps) => {
  const { t } = useTranslation()
  const [text, setText] = useState(comment.text)
  const [removed, setRemoved] = useState<string[]>([])
  const [due, setDue] = useState<TrackerDue | null>(comment.due)
  const files = comment.files.filter((file) => !removed.includes(file.id))
  const empty = text.trim() === '' && files.length === 0
  const handleSave = () =>
    onSave({ text, removeFileIds: removed, ...(comment.status === 'open' && { due }) })

  return (
    <div className={styles.editor}>
      <TextArea label={t('tracker.comments.editLabel')} hideLabel value={text} onChange={setText} />
      {comment.status === 'open' && <DuePicker due={due} today={today} onChange={setDue} />}
      <CommentFiles files={files} onRemove={(id) => setRemoved((current) => [...current, id])} />
      <div className={styles.composerBar}>
        <span className={styles.spacer} />
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t('tracker.comments.cancel')}
        </Button>
        <Button size="sm" variant="primary" disabled={empty} onClick={handleSave}>
          {t('tracker.comments.save')}
        </Button>
      </div>
    </div>
  )
}
