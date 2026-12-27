import type { KeyboardEvent, ClipboardEvent } from 'react'
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import styles from '../SubtaskEditor.module.scss'
import type { NewSubtaskProps } from '../SubtaskEditor.types'
import { subtaskLines } from '../SubtaskEditor.utils'

/**
 * Строка новой подзадачи под остальными: Enter добавляет и ждёт следующую, вставленный список
 * встаёт сразу всеми строками. Набранное не пропадает и без Enter - уход из строки его добавляет.
 */
export const NewSubtask = ({ isFirst, isFull, onAdd }: NewSubtaskProps) => {
  const { t } = useTranslation()
  const [text, setText] = useState('')

  if (isFull) return null

  const add = (value: string) => {
    const items = subtaskLines(value)

    if (items.length > 0) onAdd(items)
  }
  const handleAdd = () => {
    add(text)
    setText('')
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      handleAdd()
    }

    if (event.key === 'Escape' && text) {
      event.preventDefault()
      event.stopPropagation()
      setText('')
    }
  }
  const handlePaste = (event: ClipboardEvent) => {
    const pasted = event.clipboardData.getData('text')

    // Одна строка вставляется в поле, как обычно; список - подзадачами.
    if (!pasted.trim().includes('\n')) return

    event.preventDefault()
    add(pasted)
  }

  return (
    <li className={styles.item}>
      <span className={styles.grip} />
      <span className={styles.check}>
        <Plus className={styles.plus} aria-hidden />
      </span>
      <input
        className={styles.input}
        placeholder={t(isFirst ? 'tracker.subtasks.addFirst' : 'tracker.subtasks.add')}
        aria-label={t('tracker.subtasks.add')}
        maxLength={SUBTASK_LIMITS.text}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleAdd}
      />
    </li>
  )
}
