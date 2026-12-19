import styles from '../TasksView.module.scss'
import type { TaskListProps } from '../TasksView.types'
import { lastRunOf } from '../TasksView.utils'
import { TaskRow } from './TaskRow'
import { WritingNotice } from './WritingNotice'

/**
 * Задания открытого проекта строками; у поручения - сводка его живой жизни. Сверху - плашки
 * заданий, которые ИИ пишет в фоне (ADR 0213): новое встанет строкой по имени, а плашка видна сразу.
 */
export const TaskList = ({
  writings,
  tasks,
  runs,
  goals,
  checking,
  queued,
  now,
}: TaskListProps) => (
  <div className={styles.list}>
    {writings.map((writing) => (
      <WritingNotice key={writing.id} writing={writing} />
    ))}
    {tasks.map((task) => (
      <TaskRow
        key={task.id}
        task={task}
        lastRun={lastRunOf(runs, task.id)}
        life={goals.find((goal) => goal.taskId === task.id) ?? null}
        checking={checking.includes(task.id)}
        queued={queued[task.id] ?? 0}
        now={now}
      />
    ))}
  </div>
)
