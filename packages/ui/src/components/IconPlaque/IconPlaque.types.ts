import type { LucideIcon } from 'lucide-react'

import type { BadgeTone } from '../Badge/Badge.types'

/** md - плитка, строка списка и шапка вида (ростом с полосу вкладок), lg - шапка окна. */
export type IconPlaqueSize = 'md' | 'lg'

export type IconPlaqueProps = {
  icon: LucideIcon
  /** Тон плашки: тип узнаётся цветом. Нет - нейтральная. */
  tone?: BadgeTone | undefined
  size?: IconPlaqueSize | undefined
  /** Выключенное: тон гаснет до тихого серого, форма та же. */
  muted?: boolean | undefined
  /**
   * Без плашки - один глиф цветом тона: значок в строке, которая сама не кнопка-плитка (вид в
   * шапке группы Section md, ADR 0235). Плашка рядом с подписью читалась кнопкой.
   */
  bare?: boolean | undefined
}
