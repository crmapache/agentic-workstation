import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { CallLightTone } from '../CallLight/CallLight.types'
import type { TooltipPlacement } from '../Tooltip/Tooltip.types'

/**
 * xs - знак внутри плотной плашки (крестик на чипе), sm - строка и поле, md - полосы окна,
 * touch - под палец (телефон): квадрат --size-touch-target.
 */
export type IconButtonSize = 'xs' | 'sm' | 'md' | 'touch'

/**
 * ghost - тихая кнопка в полосе или строке; primary - главное действие (отправить); danger -
 * необратимое (остановить ИИ в капсуле Computer Use), красным, как Button danger; tinted - внутри
 * цветной плашки (крестик Notice), в её тоне, как Button tinted.
 */
export type IconButtonVariant = 'ghost' | 'primary' | 'danger' | 'tinted'

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'className' | 'children' | 'aria-label'
> & {
  icon: LucideIcon
  /** Подпись для подсказки и скринридера: у кнопки без текста других имён нет. */
  label: string
  size?: IconButtonSize
  variant?: IconButtonVariant
  /**
   * Состояние переключателя: активный вид в боковой полосе и подобное. Не задано -
   * обычная кнопка, без aria-pressed.
   */
  active?: boolean
  /** Где встаёт подсказка. В боковых полосах - сбоку, чтобы не закрыть соседние кнопки. */
  tooltipPlacement?: TooltipPlacement | undefined
  /**
   * Свет позвавшего (CallLight) цветом повода: вид в полосе иконок, где кто-то позвал человека.
   * null - гаснет; не задано - света у кнопки не бывает вовсе.
   */
  call?: CallLightTone | null | undefined
  /** Момент зова: от него фаза света. */
  callSince?: number | undefined
  /**
   * Идёт работа по нажатию (готовится звук, ждём ответа): вместо иконки - Spinner того же
   * размера. Кнопка остаётся нажимаемой - решает хозяин, отменять ли ожидание.
   */
  busy?: boolean | undefined
  /**
   * Круглая, а не скруглённый квадрат: крестик в кольце отсчёта у Toast - подложка наведения
   * ложится ровно внутрь кольца.
   */
  round?: boolean | undefined
  /**
   * Подсказка при наведении. false - подпись и так видна рядом (кнопка с подписью под значком в
   * узком накладном окне): подсказка закрыла бы её. Имя для скринридера остаётся.
   */
  tooltip?: boolean | undefined
}
