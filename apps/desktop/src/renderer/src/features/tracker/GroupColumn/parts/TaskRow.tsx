import styles from '../GroupColumn.module.scss'
import type { TaskRowProps } from '../GroupColumn.types'
import { CardTile } from '../../CardTile/CardTile'

/**
 * Задача и её продолжения слева направо, от верха задачи. Карточки одной ширины, поэтому k-е
 * продолжения всех задач группы стоят друг под другом, а высокая карточка раздвигает свой ряд.
 * Новое продолжение заводится из меню «⋯» любой карточки цепочки - окном карточки.
 */
export const TaskRow = ({ task, groupId }: TaskRowProps) => (
  <div className={styles.row} data-task-row="">
    <CardTile card={task} groupId={groupId} followUp={false} rootId={task.id} />
    {task.followUps.map((card) => (
      <CardTile key={card.id} card={card} groupId={groupId} followUp rootId={task.id} />
    ))}
  </div>
)
