import type { TrackerCard, TrackerGroup } from '@shared/tracker'

export type GroupTasksProps = {
  group: TrackerGroup
  /** Что показать: у дня - без части сделанного, у колонки - порция; остальное - за кнопкой. */
  shown: readonly TrackerCard[]
  /** Подпись кнопки, за которой остальное; нажатие - onMore. */
  moreLabel: string
  onMore: () => void
  /** Мало места: мелкие карточки и короткие подписи. */
  compact?: boolean | undefined
  /** «Add task» под карточками; у колонки со своей прокруткой он стоит отдельно, под ней. */
  withAdd?: boolean | undefined
}

export type AddTaskProps = { groupId: string; compact?: boolean | undefined }
