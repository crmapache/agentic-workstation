import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { PlaqueTone } from '../IconPlaque/IconPlaque.types'

/** solid - то, что уже есть (подключённый коннектор); dashed - приглашение добавить. */
export type TileVariant = 'solid' | 'dashed'

export type TileProps = {
  icon: LucideIcon
  /** Тон плашки иконки: тип узнаётся цветом. Нет - нейтральная. */
  iconTone?: PlaqueTone | undefined
  /**
   * Настоящее имя над заголовком - мелко моноширинным, отдельной строкой (команда скилла «adr»,
   * файл хука), когда заголовок - пересказ от ИИ. Плашка иконки остаётся у строки заголовка.
   */
  name?: string | undefined
  title: string
  /** Строка под заголовком: чей, куда. Режется многоточием. */
  description?: string | undefined
  /** Описание - объяснение, а не значение: переносится целиком, а не режется. */
  wrapDescription?: boolean | undefined
  /**
   * Заголовок - название, которое читают целиком (карточка харнесса от ИИ): переносится по
   * словам, а не режется многоточием в узкой сетке.
   */
  wrapTitle?: boolean | undefined
  /** Третья строка тише, у низа плитки: где виден, сколько всего. Режется многоточием. */
  meta?: string | undefined
  /** Состояние (Badge) в правом верхнем углу, вровень с верхом плашки иконки. */
  status?: ReactNode | undefined
  variant?: TileVariant | undefined
  /** Выключенное: плитка тише, но нажимается - открыть и включить. */
  muted?: boolean | undefined
  /** Открыта сейчас (её подробности рядом): залита, как выбранное. */
  selected?: boolean | undefined
  /**
   * Своя кнопка плитки в правом верхнем углу (звезда избранного, IconButton sm): нажимается
   * отдельно от плитки. Видна под мышью и с клавиатуры, а место под неё у заголовка есть всегда -
   * он не прыгает. С name не ставится: кнопка стоит на строке заголовка, а name сдвигает её ниже.
   */
  action?: ReactNode | undefined
  /** Кнопка action видна всегда: она говорит о состоянии плитки (запись в избранном). */
  actionShown?: boolean | undefined
  /** Плитку переставляют рукой: она сама - ручка жеста (data-drag-handle). */
  movable?: boolean | undefined
  /** Её несут рукой прямо сейчас: рамка акцента и тень всплывающего слоя. */
  lifted?: boolean | undefined
  onClick: () => void
}
