import styles from '../CardModal.module.scss'
import { useTrackerStore } from '../../tracker.store'

/**
 * Угол для уведомлений трекера поверх окна карточки: «Undo» удалённой подзадачи или комментария и отказ
 * правки нажимаются, не закрывая окна. Сами карточки сюда кладёт TrackerNotice.
 */
export const CardNotices = () => {
  const hostNotices = useTrackerStore((state) => state.hostNotices)

  return <div ref={hostNotices} popover="manual" className={styles.notices} />
}
