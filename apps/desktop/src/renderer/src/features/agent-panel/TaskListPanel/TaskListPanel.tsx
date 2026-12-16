import clsx from 'clsx'
import { ListTodo } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { tasksByProgress } from '@shared/conversation-feed'

import { Card } from '@agentic-workstation/ui/Card'
import { Spinner } from '@agentic-workstation/ui/Spinner'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { ROW_ICON_SIZE, ROW_ICON_STROKE } from '../panel.constants'
import { useTaskListStore } from '../task-list.store'
import { STATE_ICON, PAUSED_ICON, STATE_CLASS } from './TaskListPanel.constants'
import styles from './TaskListPanel.module.scss'
import type { TaskListPanelProps } from './TaskListPanel.types'
import { taskText } from './TaskListPanel.utils'

/**
 * Список задач, который ведёт модель, - над полем ввода: видно, где она сейчас и
 * сколько осталось. Пункты - по ходу работы (сделанные, идущая, ждущие), а не вразнобой, как
 * модель за них бралась. Свёрнутый - одна строка с текущей задачей. Идущая задача крутится,
 * только пока в разговоре что-то идёт; модель кончила ход, не закрыв её, - пауза: иначе
 * человек ждал бы работы, которой нет. Плитка - общая карточка, сворачивается до шапки: счёт и
 * свёрнутая текущая задача - в строке подписи. По умолчанию свёрнута; развёрнута ли - одно на
 * все разговоры и помнится (task-list.store), а не сбрасывается сменой вкладки.
 */
export const TaskListPanel = ({ tasks, isWorking }: TaskListPanelProps) => {
  const { t } = useTranslation()
  const isOpen = useTaskListStore((state) => state.isOpen)
  const toggle = useTaskListStore((state) => state.toggle)
  const done = tasks.filter((task) => task.state === 'completed').length
  const current = tasks.find((task) => task.state === 'in_progress')
  const paused = t('agentPanel.tasks.paused')

  return (
    <Card
      size="sm"
      icon={ListTodo}
      title={t('agentPanel.tasks.title')}
      hint={
        <>
          <span className={styles.progress}>
            {t('agentPanel.tasks.progress', { done, total: tasks.length })}
          </span>
          {!isOpen && current && (
            <span className={styles.current}>{taskText(current, isWorking)}</span>
          )}
        </>
      }
      collapse={{
        expanded: isOpen,
        label: isOpen ? t('agentPanel.tasks.collapse') : t('agentPanel.tasks.expand'),
        onToggle: toggle,
      }}>
      <ul className={styles.list}>
        {tasksByProgress(tasks).map((task) => {
          const isCurrent = task.state === 'in_progress'
          const isPaused = isCurrent && !isWorking
          const Icon = task.state === 'in_progress' ? null : STATE_ICON[task.state]

          return (
            <li key={task.id} className={clsx(styles.task, styles[STATE_CLASS[task.state]])}>
              <span className={clsx(styles.taskIcon, isPaused && styles.paused)}>
                {isPaused ? (
                  <Tooltip label={paused} placement="top">
                    <PAUSED_ICON
                      size={ROW_ICON_SIZE}
                      strokeWidth={ROW_ICON_STROKE}
                      role="img"
                      aria-label={paused}
                    />
                  </Tooltip>
                ) : Icon ? (
                  <Icon size={ROW_ICON_SIZE} strokeWidth={ROW_ICON_STROKE} aria-hidden />
                ) : (
                  <Spinner />
                )}
              </span>
              <span className={styles.subject}>{taskText(task, isWorking)}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
