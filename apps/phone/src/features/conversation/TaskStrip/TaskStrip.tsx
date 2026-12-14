import { useState } from 'react'
import { ListTodo } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { FeedTaskWire } from '@agentic-workstation/remote-protocol/wire-types'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import { ROW_ICON_SIZE, ROW_ICON_STROKE } from '../Feed/Feed.constants'
import styles from './TaskStrip.module.scss'

/**
 * Список дел модели - полосой во всю ширину над низом экрана, вплотную к полю ввода, как список
 * над полем в панели IDE: шапка «Tasks 2 of 5» и что делается сейчас, пункты - по нажатию.
 * Плиткой в конце ленты он уезжал с лентой и стоял под строкой «работает» (просьба владельца):
 * теперь «работает» - последней строкой ленты, над ним. Закрытый список уходит сразу, как в окне.
 * Отметка пункта стоит у первой строки его текста, а не посередине длинного пункта.
 */
export const TaskStrip = ({ tasks }: { tasks: readonly FeedTaskWire[] }) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)

  if (!tasks.some((task) => task.state !== 'completed')) return null

  const done = tasks.filter((task) => task.state === 'completed').length
  const current = tasks.find((task) => task.state === 'in_progress')

  return (
    <div className={styles.taskStrip}>
      <Disclosure size="md" expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
        <ListTodo
          className={styles.icon}
          size={ROW_ICON_SIZE}
          strokeWidth={ROW_ICON_STROKE}
          aria-hidden
        />
        <span className={styles.title}>{t('feed.tasks', { done, total: tasks.length })}</span>
        {current && <span className={styles.current}>{current.activeForm || current.subject}</span>}
      </Disclosure>
      {isOpen && (
        <ul className={styles.tasks}>
          {tasks.map((task) => (
            <li key={task.id} className={styles.task}>
              <span className={styles.mark}>
                <ChoiceMark shape="square" tone="success" checked={task.state === 'completed'} />
              </span>
              <span className={styles.subject} data-case={letterCase(task.subject)}>
                {task.subject}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
