import styles from '../WeekBoard.module.scss'
import type { UndatedTrayProps } from '../WeekBoard.types'
import { CardTile } from '../../CardTile/CardTile'
import { AddTask } from '../../GroupTasks/parts/AddTask'

/**
 * Карточки без срока - рядом, который листается вбок: отсюда их тащат в день, сюда - чтобы срок
 * снять.
 */
export const UndatedTray = ({ group }: UndatedTrayProps) => (
  <section className={styles.tray} data-group-column={group.id} aria-label={group.title}>
    <div className={styles.trayRow} data-group-body="" data-sideways="" data-board-scroll="">
      {group.tasks.map((card) => (
        <div key={card.id} className={styles.trayCard}>
          <CardTile card={card} groupId={group.id} inDay />
        </div>
      ))}
      <div className={styles.trayCard} data-group-end="">
        <AddTask groupId={group.id} />
      </div>
    </div>
  </section>
)
