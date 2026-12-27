import type { DragEvent, KeyboardEvent } from 'react'
import { useState } from 'react'
import { clsx } from 'clsx'
import { Trash2, GripVertical, SquareArrowOutUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import styles from '../SubtaskEditor.module.scss'
import type { SubtaskItemProps } from '../SubtaskEditor.types'
import { ActionsMenu } from '../../ActionsMenu/ActionsMenu'
import type { ActionLeaf } from '../../ActionsMenu/ActionsMenu.types'
import { SubtaskDay } from './SubtaskDay'
import { SubtaskWaits } from './SubtaskWaits'

/** Верхняя половина строки под рукой - встать перед ней, нижняя - после. */
const sideOf = (event: DragEvent<HTMLElement>) => {
  const box = event.currentTarget.getBoundingClientRect()

  return event.clientY < box.top + box.height / 2 ? 'before' : 'after'
}

/**
 * Подзадача в окне карточки: точки переноса, галочка, текст (нажатие - правка на месте: Enter
 * сохраняет, Esc отменяет, пустой - удаляет), справа день и меню, под текстом - чего ждёт. Чего нет, то
 * появляется под рукой кнопкой справа: у большинства шагов нет ни дня, ни ожидания.
 */
export const SubtaskItem = ({
  subtask,
  actions,
  today,
  drop,
  onGrab,
  onOver,
  onDrop,
  onRelease,
  onShift,
}: SubtaskItemProps) => {
  const { t } = useTranslation()
  // Правка текста и тот, с которого она началась: пока поле открыто, подзадачу может переименовать ИИ, и
  // нетронутое поле не должно вернуть ей прежние слова.
  const [draft, setDraft] = useState<{ from: string; text: string } | null>(null)
  const { id, text, done } = subtask
  const { extract } = actions
  const items: ActionLeaf[] = [
    ...(extract
      ? [
          {
            key: 'card',
            icon: SquareArrowOutUpRight,
            label: t('tracker.subtasks.makeCard'),
            onSelect: () => extract(id),
          },
        ]
      : []),
    {
      key: 'delete',
      icon: Trash2,
      label: t('tracker.subtasks.delete'),
      danger: true,
      onSelect: () => actions.remove(id),
    },
  ]
  const handleSave = () => {
    const next = draft?.text.trim()

    setDraft(null)
    if (next === undefined || next === draft?.from || next === text) return

    if (next) actions.update(id, { text: next })
    else actions.remove(id)
  }
  const handleEditKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSave()
    if (event.key !== 'Escape') return

    // Esc отменяет правку, а не закрывает окно карточки.
    event.preventDefault()
    event.stopPropagation()
    setDraft(null)
  }
  const handleRowKey = (event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return

    event.preventDefault()
    onShift(event.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <li
      className={styles.item}
      data-drop={drop ?? undefined}
      onDragOver={(event) => {
        event.preventDefault()
        onOver(sideOf(event))
      }}
      onDrop={(event) => {
        event.preventDefault()
        onDrop()
      }}>
      <span
        className={styles.grip}
        draggable
        aria-hidden
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', text)
          onGrab()
        }}
        onDragEnd={onRelease}>
        <GripVertical />
      </span>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={text}
        className={styles.check}
        onKeyDown={handleRowKey}
        onClick={() => actions.update(id, { done: !done })}>
        <ChoiceMark shape="square" checked={done} tone="success" />
      </button>
      {draft === null ? (
        <button
          type="button"
          className={clsx(styles.text, done && styles.done)}
          data-case={letterCase(text)}
          onKeyDown={handleRowKey}
          onClick={() => setDraft({ from: text, text })}>
          {text}
        </button>
      ) : (
        <input
          autoFocus
          className={styles.input}
          aria-label={t('tracker.subtasks.text')}
          maxLength={SUBTASK_LIMITS.text}
          value={draft.text}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          onKeyDown={handleEditKey}
          onBlur={handleSave}
        />
      )}
      <SubtaskWaits subtask={subtask} onChange={(fields) => actions.update(id, fields)} />
      <span className={clsx(styles.tools, styles.day)}>
        <SubtaskDay
          subtask={subtask}
          today={today}
          onChange={(fields) => actions.update(id, fields)}
        />
        <span className={styles.quiet}>
          <ActionsMenu label={t('tracker.subtasks.menu', { text })} items={items} />
        </span>
      </span>
    </li>
  )
}
