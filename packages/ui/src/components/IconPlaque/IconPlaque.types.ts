import type { LucideIcon } from 'lucide-react'

import type { BadgeTone } from '../Badge/Badge.types'

/**
 * Опознавательный тон логотипа сервиса (ADR 0254): по нему узнают, чей вход, смысла «внимание» или
 * «ошибка» у него нет. Те же тона, что у иконок типов файлов; чёрный и белый бренд - neutral.
 */
export type LogoTone =
  'blue' | 'cyan' | 'teal' | 'green' | 'yellow' | 'orange' | 'red' | 'violet' | 'pink'

/** Тон плашки: смысл (метка, вид предмета) или логотип сервиса. */
export type PlaqueTone = BadgeTone | LogoTone

/** md - плитка, строка списка и шапка вида (ростом с полосу вкладок), lg - шапка окна. */
export type IconPlaqueSize = 'md' | 'lg'

export type IconPlaqueProps = {
  icon: LucideIcon
  /** Тон плашки: тип узнаётся цветом. Нет - нейтральная. */
  tone?: PlaqueTone | undefined
  size?: IconPlaqueSize | undefined
  /** Выключенное: тон гаснет до тихого серого, форма та же. */
  muted?: boolean | undefined
  /**
   * Без плашки - один глиф цветом тона: значок в строке, которая сама не кнопка-плитка (вид в
   * шапке группы Section md, ADR 0235). Плашка рядом с подписью читалась кнопкой.
   */
  bare?: boolean | undefined
}
