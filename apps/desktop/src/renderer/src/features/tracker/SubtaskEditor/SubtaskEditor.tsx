import { useState } from 'react'
import { EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SUBTASK_LIMITS, subtaskProgress } from '@shared/tracker-subtasks'

import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'
import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import styles from './SubtaskEditor.module.scss'
import type { SubtaskDrop, SubtaskEditorProps } from './SubtaskEditor.types'
import { placeOf } from './SubtaskEditor.utils'
import { NewSubtask } from './parts/NewSubtask'
import { SubtaskItem } from './parts/SubtaskItem'

/**
 * Подзадачи в окне карточки (ADR 0296, вариант «Под описанием»): счёт с полосой - кусок на
 * подзадачу, ждущая жёлтым, - сами подзадачи и строка новой. Правятся сразу, без Edit, как лог:
 * текст - нажатием на него, день - справа, «ждём» - под текстом, порядок - за точки слева или Alt+стрелками.
 */
export const SubtaskEditor = ({ subtasks, actions, today }: SubtaskEditorProps) => {
  const { t } = useTranslation()
  const [hidesDone, setHidesDone] = useState(false)
  const [grabbed, setGrabbed] = useState<string | null>(null)
  const [over, setOver] = useState<SubtaskDrop | null>(null)
  const { done, count } = subtaskProgress(subtasks)
  const shown = hidesDone ? subtasks.filter((one) => !one.done) : subtasks
  const release = () => {
    setGrabbed(null)
    setOver(null)
  }
  const handleDrop = () => {
    const beforeId = grabbed && over ? placeOf(subtasks, grabbed, over) : undefined

    if (grabbed && beforeId !== undefined) actions.move(grabbed, beforeId)
    release()
  }
  const handleShift = (id: string, delta: -1 | 1) => {
    const next = shown[shown.findIndex((one) => one.id === id) + delta]
    const beforeId =
      next && placeOf(subtasks, id, { id: next.id, side: delta < 0 ? 'before' : 'after' })

    if (beforeId !== undefined) actions.move(id, beforeId)
  }

  return (
    <section className={styles.editor} aria-label={t('tracker.subtasks.title')}>
      {count > 0 && (
        <div className={styles.head}>
          <h4 className={styles.title}>
            {t('tracker.subtasks.title')}
            <span className={styles.count}>{`${done}/${count}`}</span>
          </h4>
          <span className={styles.bar}>
            <ProgressBar
              label={t('tracker.subtasks.progress', { done, count })}
              steps={subtasks.map((one) => ({
                key: one.id,
                tone: one.done ? 'success' : one.waits ? 'warning' : 'rest',
              }))}
            />
          </span>
          {done > 0 && (
            <ToggleChip
              size="sm"
              label={t('tracker.subtasks.hideDone')}
              leading={<EyeOff className={styles.chipIcon} aria-hidden />}
              pressed={hidesDone}
              onChange={setHidesDone}
            />
          )}
        </div>
      )}
      <ul className={styles.list}>
        {shown.map((one) => (
          <SubtaskItem
            key={one.id}
            subtask={one}
            actions={actions}
            today={today}
            drop={grabbed !== null && over?.id === one.id ? over.side : null}
            onGrab={() => setGrabbed(one.id)}
            onOver={(side) => {
              if (grabbed) setOver({ id: one.id, side })
            }}
            onDrop={handleDrop}
            onRelease={release}
            onShift={(delta) => handleShift(one.id, delta)}
          />
        ))}
        <NewSubtask
          isFirst={count === 0}
          isFull={count >= SUBTASK_LIMITS.count}
          onAdd={actions.add}
        />
      </ul>
    </section>
  )
}
